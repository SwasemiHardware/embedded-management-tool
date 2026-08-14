from pydantic import BaseModel
from typing import Optional, Any, Callable
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from Security.current_user import get_current_user
from database.postgres_db import get_db, AsyncSessionLocal
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
import httpx
import re
import json
import os
import time
import glob
import asyncio
import sys
import logging
from collections import OrderedDict
from bs4 import BeautifulSoup
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'


logger = logging.getLogger(__name__)

try:
    from playwright.async_api import async_playwright
    PLAYWRIGHT_AVAILABLE = True
except ImportError:
    PLAYWRIGHT_AVAILABLE = False

os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "D:\\playwright-browsers")

try:
    from scrapling.fetchers import StealthySession as _StealthySession
    SCRAPLING_AVAILABLE = True
except ImportError:
    SCRAPLING_AVAILABLE = False

_SCRAPLING_SESSION: Any = None


def _get_scrapling_session():
    global _SCRAPLING_SESSION
    if _SCRAPLING_SESSION is None and SCRAPLING_AVAILABLE:
        _SCRAPLING_SESSION = _StealthySession(solve_cloudflare=True, headless=True)
        _SCRAPLING_SESSION.start()
    return _SCRAPLING_SESSION


# ─── Data models ─────────────────────────────────────────────

class ScrapeRequest(BaseModel):
    url: str
    extract_tiers: bool = True
    refresh: bool = False


class TierPrice(BaseModel):
    min_qty: Optional[int] = None
    max_qty: Optional[int] = None
    price: Optional[float] = None
    raw_text: Optional[str] = None


class ScrapeResponse(BaseModel):
    price: Optional[float] = None
    currency: Optional[str] = None
    raw_text: Optional[str] = None
    sku: Optional[str] = None
    mpn: Optional[str] = None
    tiered_pricing: list[TierPrice] = []
    available: Optional[bool] = None
    available_qty: Optional[int] = None
    title: Optional[str] = None
    datasheet_url: Optional[str] = None
    scraped_specs: dict[str, str] = {}
    success: bool


# ─── Utilities ────────────────────────────────────────────────

CURRENCY_MAP = OrderedDict([
    ("\u20b9", "INR"), ("Rs", "INR"), ("INR", "INR"),
    ("$", "USD"), ("US$", "USD"), ("USD", "USD"),
    ("\u20ac", "EUR"), ("EUR", "EUR"),
    ("\u00a3", "GBP"), ("GBP", "GBP"),
    ("\u00a5", "JPY"), ("JPY", "JPY"),
    ("C$", "CAD"), ("CAD", "CAD"),
    ("A$", "AUD"), ("AUD", "AUD"),
])

BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/125.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.5",
    "Cache-Control": "no-cache",
}


def _parse_price(raw: str) -> float | None:
    cleaned = raw.replace(",", "").replace("\u20b9", "").replace("Rs", "").strip()
    nums = re.findall(r"\d+\.?\d*", cleaned)
    if not nums:
        return None
    for n in nums:
        val = float(n)
        if 0.01 <= val <= 99999999:
            return val
    return float(nums[0])


def _detect_currency(text: str, found_currency: str | None = None) -> str | None:
    if found_currency:
        return found_currency
    for sym, code in CURRENCY_MAP.items():
        if sym in text:
            return code
    return None


def _parse_qty_range(text: str) -> tuple[int | None, int | None]:
    m = re.search(r"(\d+)\s*[-]\s*(\d+)", text)
    if m:
        return int(m.group(1)), int(m.group(2))
    m = re.search(r"(?:\b|>)\s*(\d+)\s*\+", text)
    if m:
        return int(m.group(1)), None
    m = re.match(r"\s*(\d+)\s*$", text)
    if m:
        return int(m.group(1)), int(m.group(1))
    return None, None


def _dedupe_tiers(tiers: list[TierPrice]) -> list[TierPrice]:
    seen_min = set()
    result = []
    for t in sorted(tiers, key=lambda x: x.min_qty or 0):
        if t.min_qty not in seen_min:
            seen_min.add(t.min_qty)
            result.append(t)
    return result


# ─── Playwright browser path detection ─────────────────────
_CHROMIUM_PATH: str | None = None
_PW_HOME = os.environ.get(
    "PLAYWRIGHT_BROWSERS_PATH",
    os.path.join(os.path.expanduser("~"), "AppData", "Local", "ms-playwright"),
)
for _pattern in [
    os.path.join(_PW_HOME, "chromium_headless_shell-*", "chrome-headless-shell-win64", "chrome-headless-shell.exe"),
    os.path.join(_PW_HOME, "chromium-*", "chrome-win64", "chrome.exe"),
]:
    _matches = sorted(glob.glob(_pattern, recursive=False), reverse=True)
    if _matches and os.path.exists(_matches[0]):
        _CHROMIUM_PATH = _matches[0]
        break


# ─── Caching (production-safe, TTL-based) ────────────────────

SCRAPE_CACHE: dict[str, tuple[float, dict]] = {}
CACHE_TTL = 300  # 5 minutes


def _get_cached(url: str) -> dict | None:
    entry = SCRAPE_CACHE.get(url)
    if entry and (time.time() - entry[0]) < CACHE_TTL:
        return entry[1]
    if url in SCRAPE_CACHE:
        del SCRAPE_CACHE[url]
    return None


def _set_cache(url: str, data: dict):
    SCRAPE_CACHE[url] = (time.time(), data)
    # Evict oldest entries if cache grows too large
    if len(SCRAPE_CACHE) > 200:
        oldest = sorted(SCRAPE_CACHE.items(), key=lambda x: x[1][0])[:50]
        for k, _ in oldest:
            del SCRAPE_CACHE[k]


# ─── Generic extraction strategies ──────────────────────────

def _extract_json_ld(soup: BeautifulSoup) -> list[dict]:
    items = []
    for script in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(script.string)
            raw = data if isinstance(data, list) else [data]
            for item in raw:
                if isinstance(item, dict):
                    items.append(item)
                    graph = item.get("@graph")
                    if isinstance(graph, list):
                        items.extend(g for g in graph if isinstance(g, dict))
        except (json.JSONDecodeError, AttributeError, TypeError):
            pass
    return items


def _extract_from_json_ld(items: list[dict]) -> dict:
    result = {}
    for item in items:
        offers = item.get("offers", {})
        if isinstance(offers, dict):
            offers = [offers]
        elif not isinstance(offers, list):
            offers = []
        for off in offers:
            if isinstance(off, dict) and off.get("price"):
                try:
                    result["price"] = float(off["price"])
                    result["currency"] = off.get("priceCurrency", result.get("currency"))
                except (ValueError, TypeError):
                    pass

        if "sku" in item and not result.get("sku"):
            result["sku"] = str(item["sku"])
        if "mpn" in item and not result.get("mpn"):
            result["mpn"] = str(item["mpn"])
        if "name" in item and not result.get("title"):
            result["title"] = str(item["name"])

        avail = item.get("offers", {})
        if isinstance(avail, dict) and "availability" in avail:
            a = str(avail.get("availability", ""))
            result["available"] = "InStock" in a or "instock" in a.lower()
        elif isinstance(avail, list) and avail:
            a = str(avail[0].get("availability", ""))
            result["available"] = "InStock" in a or "instock" in a.lower()

        main = item.get("mainEntity", {})
        if isinstance(main, dict):
            offs_list = main.get("offers", [])
            if isinstance(offs_list, dict):
                offs_list = [offs_list]
            for off in offs_list if isinstance(offs_list, list) else []:
                if isinstance(off, dict) and off.get("price"):
                    try:
                        result["price"] = float(off["price"])
                        result["currency"] = off.get("priceCurrency", result.get("currency"))
                    except (ValueError, TypeError):
                        pass
    return result


def _extract_meta_tags(soup: BeautifulSoup) -> dict:
    result = {}
    meta_map = {
        "product:price:amount": "price",
        "og:price:amount": "price",
        "product:price:currency": "currency",
        "og:price:currency": "currency",
        "product:retailer_item_id": "sku",
        "product:sku": "sku",
        "og:title": "title",
    }
    for tag in soup.find_all("meta"):
        prop = tag.get("property", tag.get("name", "")).strip()
        content = tag.get("content", "").strip()
        if prop in meta_map and content:
            key = meta_map[prop]
            if key == "price":
                try:
                    result["price"] = float(content)
                except ValueError:
                    pass
            else:
                result[key] = content
    return result


PRICE_SELECTORS = [
    ".woocommerce-Price-amount",
    ".price .amount",
    "span.amount",
    ".product-price .amount",
    ".product-price__price",
    ".price-box .price",
    ".product__price",
    ".prod-price",
    "[data-price]",
    ".price--main",
    ".current-price",
    ".sale-price",
    ".offer-price",
    ".selling-price",
    ".catalog-price",
    ".price-value",
    ".final-price",
    ".item-price",
    "[itemprop='price']",
    "[class*='price']",
]


def _extract_css_prices(soup: BeautifulSoup) -> list[dict]:
    found = []
    seen_texts = set()
    for sel in PRICE_SELECTORS:
        for el in soup.select(sel):
            raw = el.get_text(strip=True)
            if not raw or raw in seen_texts:
                continue
            seen_texts.add(raw)
            val = _parse_price(raw)
            cur = _detect_currency(raw)
            if val is not None:
                found.append({"price": val, "currency": cur, "raw_text": raw})
    return found


def _extract_sku_patterns(soup: BeautifulSoup) -> list[str]:
    skus = set()
    body = soup.get_text()
    patterns = [
        (
            r"(?:SKU|Part\s*(?:No|Number|#)|Prod\.?\s*ID|"
            r"Item\s*(?:No|Number|#)|Model\s*(?:No|Number|#)|"
            r"Order\s*(?:Code|Number|#)|Stock\s*Code|"
            r"Ref\.?\s*#|Cust\.?\s*(?:Part|Code))"
            r"\s*[:#;]\s*(\S+)"
        ),
        (
            r"(?:MPN|Mfr\.?\s*(?:Part|No|#)|"
            r"Manufacturer\s*(?:Part|No|#))"
            r"\s*[:#;]\s*(\S+)"
        ),
    ]
    for pat in patterns:
        for m in re.finditer(pat, body, re.IGNORECASE):
            code = m.group(1).strip().rstrip(".,;:)]}")
            if code and len(code) >= 2 and len(code) <= 60:
                skus.add(code)
    inputs = soup.select('input[name^="sku"], input[name^="product_id"], input[name^="variant_id"], input[data-sku]')
    for inp in inputs:
        val = inp.get("value", "").strip()
        if val:
            skus.add(val)
    return list(skus)


def _extract_tiered_pricing(soup: BeautifulSoup) -> list[TierPrice]:
    tiers = []

    # Strategy 1: Tables with Qty/Price columns
    table_headers = {"qty", "qty.", "quantity", "q'ty", "min", "from", "range", "qty range"}
    price_headers = {"price", "unit price", "price/unit", "price per unit", "rate", "your price", "discounted price"}
    for table in soup.find_all("table"):
        rows = table.find_all("tr")
        if len(rows) < 2:
            continue
        # Find the header row (not a merged/section header)
        header_row_idx = None
        for idx, row in enumerate(rows):
            cells = row.find_all(["th", "td"])
            if len(cells) < 2:
                continue
            texts = [h.get_text(strip=True).lower() for h in cells]
            has_qty = has_price = False
            for t in texts:
                if any(q in t for q in table_headers):
                    has_qty = True
                if any(p in t for p in price_headers) or "price" in t:
                    has_price = True
            if has_qty and has_price:
                header_row_idx = idx
                break
        if header_row_idx is None:
            header_row_idx = 0
            # Fallback: check if row 0 has qty+price columns
            header_cells = rows[0].find_all(["th", "td"])
            header_texts = [h.get_text(strip=True).lower() for h in header_cells]
            qty_col = price_col = None
            max_col = None
            for i, ht in enumerate(header_texts):
                if ht in table_headers:
                    qty_col = i
                elif ht == "max" or "max" in ht:
                    max_col = i
                elif ht in price_headers or "price" in ht:
                    price_col = i
            if qty_col is None or price_col is None:
                continue
        else:
            header_cells = rows[header_row_idx].find_all(["th", "td"])
            header_texts = [h.get_text(strip=True).lower() for h in header_cells]
            qty_col = price_col = None
            max_col = None
            for i, ht in enumerate(header_texts):
                is_price = any(p in ht for p in price_headers) or "price" in ht
                is_qty = any(q in ht for q in table_headers)
                if is_price:
                    if price_col is None:
                        price_col = i
                elif is_qty:
                    if qty_col is None:
                        qty_col = i
                elif "max" in ht:
                    max_col = i
            if qty_col is None or price_col is None:
                continue

        for row in rows[header_row_idx + 1:]:
            cells = row.find_all(["td", "th"])
            if len(cells) <= max(qty_col, price_col):
                continue
            min_q, _ = _parse_qty_range(cells[qty_col].get_text(strip=True))
            max_q = None
            if max_col is not None and len(cells) > max_col:
                max_text = cells[max_col].get_text(strip=True)
                if max_text.lower() not in ("and more.", "unlimited", "∞", ""):
                    try:
                        max_q = int(re.sub(r"[^\d]", "", max_text))
                    except: pass
            val = _parse_price(cells[price_col].get_text(strip=True))
            if val is not None and min_q is not None:
                tiers.append(TierPrice(min_qty=min_q, max_qty=max_q, price=val))
        if tiers:
            return _dedupe_tiers(tiers)

    # Strategy 2: Volume pricing containers
    for sel in [".tier-prices", ".tier-pricing", ".volume-pricing", ".bulk-pricing",
                ".qty-pricing", ".pricing__tiers", ".price-tier", "[class*='tier-price']",
                ".quantity-break", ".price-breaks", ".wad-qty-pricing-table"]:
        container = soup.select_one(sel)
        if not container:
            continue
        items = container.select("li, .tier-item, .price-row, tr, .flex-item") or [container]
        for item in items:
            text = item.get_text(" ", strip=True)
            parts = re.split(r"[:@]", text, maxsplit=1)
            if len(parts) == 2:
                qty_text, price_text = parts[0].strip(), parts[1].strip()
            else:
                nums = re.findall(r"\d[\d,]*\.?\d*", text)
                prices = [n for n in nums if 0.01 <= float(n.replace(",", "")) <= 99999999]
                qty_text, price_text = text, prices[-1] if prices else ""
            min_q, max_q = _parse_qty_range(qty_text)
            val = _parse_price(price_text)
            if val is not None and min_q is not None:
                tiers.append(TierPrice(min_qty=min_q, max_qty=max_q, price=val, raw_text=price_text))
        if tiers:
            return _dedupe_tiers(tiers)

    # Strategy 3: Body text patterns (requires currency symbol)
    body = soup.get_text()
    for m in re.finditer(r"(\d+)\s*[-]\s*(\d+)\s*[:\-]?\s*([₹$€£¥]\s*[\d,]+\.?\d*)", body):
        min_q, max_q = int(m.group(1)), int(m.group(2))
        val = _parse_price(m.group(3))
        if val is not None and 0.01 <= val <= 50000 and min_q <= 1000 and max_q <= 100000:
            tiers.append(TierPrice(min_qty=min_q, max_qty=max_q, price=val, raw_text=m.group(0)))
        elif val is not None and val <= 50000 and min_q <= 1000:
            tiers.append(TierPrice(min_qty=min_q, max_qty=max_q, price=val, raw_text=m.group(0)))

    return _dedupe_tiers(tiers)


def _detect_availability(soup: BeautifulSoup) -> bool | None:
    el = soup.select_one("[itemprop='availability'], .stock, .availability, [class*='stock']")
    if el:
        text = el.get_text(strip=True).lower()
        if "in stock" in text or "instock" in text:
            return True
        if "out of stock" in text or "outofstock" in text:
            return False
    meta = soup.find("meta", property="product:availability")
    if meta:
        v = meta.get("content", "").lower()
        if "in stock" in v:
            return True
        if "out of stock" in v:
            return False
    return None


def _extract_stock_qty(soup: BeautifulSoup) -> int | None:
    """Extract numeric stock quantity from page."""
    # Element with stock class that contains a number
    for el in soup.select(".stock, [class*='stock'], .availability, .inventory_count"):
        txt = el.get_text(strip=True)
        m = re.search(r"(\d+)\s*(?:in stock|available|units?|pieces?|pcs?)", txt, re.I)
        if m:
            return int(m.group(1))
    # JSON-LD
    for script in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(script.string)
            offers = None
            if isinstance(data, dict):
                offers = data.get("offers")
            elif isinstance(data, list):
                for item in data:
                    if isinstance(item, dict) and "offers" in item:
                        offers = item["offers"]
                        break
            if isinstance(offers, dict):
                qty = offers.get("inventoryLevel") or offers.get("stockLevel") or offers.get("availableStock")
                if qty is not None:
                    try: return int(qty)
                    except: pass
        except: pass
    # Body text: "N in stock" or "N available"
    body = soup.get_text()
    for p in [r"(\d+)\s*(?:in stock|available)\b",
              r"(?:in stock|available)\s*[:\-]?\s*(\d+)\b",
              r"(?:stock|qty|quantity)\s*[:\-]?\s*(\d+)\b"]:
        m = re.search(p, body, re.I)
        if m:
            try: return int(m.group(1))
            except: pass
    return None


# ─── Site-specific parsers ─────────────────────────────────

class SiteParser:
    def __init__(self, name: str, domains: list[str], parse: Callable[[BeautifulSoup], dict]):
        self.name = name
        self.domains = [d.lower().lstrip("www.") for d in domains]
        self.parse = parse

    def matches(self, url: str) -> bool:
        for d in self.domains:
            if d in url.lower():
                return True
        return False


def _parse_ktron(soup: BeautifulSoup) -> dict:
    result = {}
    json_ld_items = _extract_json_ld(soup)
    result.update(_extract_from_json_ld(json_ld_items))
    meta = _extract_meta_tags(soup)
    if meta.get("price") and not result.get("price"):
        result["price"] = meta["price"]
        result["currency"] = meta.get("currency", "INR")
    els = soup.select(".woocommerce-Price-amount, span.amount, .price .amount")
    if els and not result.get("raw_text"):
        result["raw_text"] = els[0].get_text(strip=True)
    if not result.get("price") and els:
        val = _parse_price(els[0].get_text(strip=True))
        if val:
            result["price"] = val
            result["currency"] = result.get("currency") or "INR"
    if not result.get("price"):
        meta = _extract_meta_tags(soup)
        if meta.get("price"):
            result["price"] = meta["price"]
            result["currency"] = meta.get("currency", "INR")
    if not result.get("sku"):
        for el in soup.select(".sku, .product_meta .sku, [itemprop='sku']"):
            sku = el.get_text(strip=True)
            if sku and sku != "N/A":
                result["sku"] = sku
                break
    if not result.get("sku"):
        body = soup.get_text()
        m = re.search(r"SKU\s*[:#;]?\s*(\S+)", body)
        if m:
            result["sku"] = m.group(1).strip()
    title_el = soup.find("h1") or soup.find("title")
    if title_el and not result.get("title"):
        result["title"] = title_el.get_text(strip=True)
    if result.get("available") is None:
        avail = soup.select_one(".stock, [class*='stock']")
        if avail:
            result["available"] = "in stock" in avail.get_text(strip=True).lower()

    # Extract specs from WooCommerce attribute table
    specs: dict[str, str] = {}
    attr_table = soup.select_one("table.woocommerce-product-attributes.shop_attributes")
    if attr_table:
        for row in attr_table.find_all("tr"):
            th = row.select_one("th.woocommerce-product-attributes-item__label")
            td = row.select_one("td.woocommerce-product-attributes-item__value")
            if th and td:
                key = th.get_text(strip=True)
                val = td.get_text(strip=True)
                if key and val:
                    specs[key] = val
    # Extract features from description tab
    desc_tab = soup.select_one("#tab-description, .mf-Tabs-panel--description")
    if desc_tab:
        h4 = desc_tab.find("h4")
        if h4 and "features" in h4.get_text(strip=True).lower():
            ul = h4.find_next_sibling("ul")
            if ul:
                features = [li.get_text(strip=True) for li in ul.find_all("li") if li.get_text(strip=True)]
                if features:
                    specs["Features"] = "; ".join(features)
    if specs:
        result["scraped_specs"] = specs
    else:
        result["scraped_specs"] = {}  # prevent generic fallback from picking up pricing tables
    return result


def _parse_robu(soup: BeautifulSoup) -> dict:
    result = {}
    # Site was rebuilt; try generic JSON-LD / meta extraction first
    json_ld_items = _extract_json_ld(soup)
    result.update(_extract_from_json_ld(json_ld_items))
    meta = _extract_meta_tags(soup)
    if meta.get("price") and not result.get("price"):
        result["price"] = meta["price"]
        result["currency"] = meta.get("currency", "INR")
    if meta.get("title") and not result.get("title"):
        result["title"] = meta["title"]
    # Legacy WooCommerce selectors (pre-redesign)
    if not result.get("price") or not result.get("raw_text"):
        el = soup.select_one(".price .amount, .woocommerce-Price-amount, span.amount, [class*='price'] .amount")
        if el and not result.get("raw_text"):
            result["raw_text"] = el.get_text(strip=True)
        if not result.get("price") and el:
            val = _parse_price(el.get_text(strip=True))
            if val:
                result["price"] = val
    # SKU from product meta
    if not result.get("sku"):
        for sel in [".sku", ".product_meta .sku", "[itemprop='sku']", ".product-info .sku"]:
            el = soup.select_one(sel)
            if el:
                sku = el.get_text(strip=True)
                if sku and sku != "N/A":
                    result["sku"] = sku
                    break
    if not result.get("title"):
        h1 = soup.find("h1")
        if h1:
            result["title"] = h1.get_text(strip=True)
    return result


def _parse_generic(soup: BeautifulSoup) -> dict:
    result = {}
    json_ld_items = _extract_json_ld(soup)
    result.update(_extract_from_json_ld(json_ld_items))
    meta = _extract_meta_tags(soup)
    for key in ["price", "currency", "sku", "title"]:
        if not result.get(key) and meta.get(key):
            result[key] = meta[key]
    css_prices = _extract_css_prices(soup)
    if not result.get("price") and css_prices:
        best = css_prices[0]
        result["price"] = best["price"]
        result["currency"] = result.get("currency") or best["currency"]
        result["raw_text"] = best["raw_text"]
    elif not result.get("raw_text") and css_prices:
        result["raw_text"] = css_prices[0]["raw_text"]
    if not result.get("price"):
        body = soup.get_text()
        for pat in [r"(?:Rs\.?\s*|₹\s*|INR\s*|MRP\s*:?\s*|Sale\s*Price\s*:?\s*|Price\s*:?\s*)([\d,]+\.?\d*)",
                     r"([\d,]+\.?\d*)\s*(?:Rs\.?|₹|INR)"]:
            m = re.search(pat, body, re.IGNORECASE)
            if m:
                try:
                    val = float(m.group(1).replace(",", ""))
                    if 0.01 <= val <= 99999999:
                        result["price"] = val
                        result["currency"] = result.get("currency") or "INR"
                        result["raw_text"] = m.group(0)
                        break
                except ValueError:
                    pass
    if not result.get("sku"):
        skus = _extract_sku_patterns(soup)
        if skus:
            result["sku"] = skus[0]
            if len(skus) > 1:
                result["mpn"] = skus[1]
    if not result.get("title"):
        title_tag = soup.find("title")
        if title_tag:
            result["title"] = title_tag.get_text(strip=True)
    h1 = soup.find("h1")
    if h1:
        result["title"] = h1.get_text(strip=True)
    if result.get("available") is None:
        result["available"] = _detect_availability(soup)
    return result


def _parse_techtonics(soup: BeautifulSoup) -> dict:
    result = {}
    json_ld_items = _extract_json_ld(soup)
    result.update(_extract_from_json_ld(json_ld_items))
    meta = _extract_meta_tags(soup)
    for key in ["price", "currency", "sku", "title"]:
        if not result.get(key) and meta.get(key):
            result[key] = meta[key]
    if not result.get("price"):
        els = soup.select(".woocommerce-Price-amount, span.amount, .price .amount")
        for el in els:
            val = _parse_price(el.get_text(strip=True))
            if val:
                result["price"] = val
                result["currency"] = result.get("currency") or "INR"
                if not result.get("raw_text"):
                    result["raw_text"] = el.get_text(strip=True)
                break
    if not result.get("sku"):
        for el in soup.select(".sku, .product_meta .sku, [itemprop='sku']"):
            sku = el.get_text(strip=True)
            if sku and sku != "N/A":
                result["sku"] = sku
                break
    if not result.get("sku"):
        meta_sku = soup.find("meta", property="product:retailer_item_id")
        if meta_sku:
            result["sku"] = meta_sku["content"]
    h1 = soup.find("h1")
    if h1:
        result["title"] = h1.get_text(strip=True)
    if result.get("available") is None:
        avail = soup.select_one(".stock, [class*='stock']")
        if avail:
            result["available"] = "in stock" in avail.get_text(strip=True).lower()

    # Extract specs from #tab-description specifications list
    desc_tab = soup.select_one("#tab-description")
    if desc_tab:
        strong = desc_tab.find("strong", string=re.compile(r"Specifications", re.I))
        if strong:
            ul = strong.find_next("ul")
            if ul:
                specs: dict[str, str] = {}
                for li in ul.find_all("li"):
                    text = li.get_text(strip=True)
                    if ":" in text:
                        key, val = text.split(":", 1)
                        specs[key.strip()] = val.strip()
                    elif text:
                        specs[text] = ""
                if specs:
                    result["scraped_specs"] = specs
    return result


def _parse_sunrom(soup: BeautifulSoup) -> dict:
    result = {}
    title_el = soup.find("h1")
    if title_el:
        result["title"] = title_el.get_text(strip=True)
    price_el = soup.select_one(".label-product.label-green")
    if price_el:
        text = price_el.get_text(strip=True)
        result["raw_text"] = text
        val = _parse_price(text)
        if val:
            result["price"] = val
            result["currency"] = "INR"
    panel_heading = soup.find("h4")
    if panel_heading:
        m = re.search(r"Product Code\s*(\S+)", panel_heading.get_text())
        if m:
            result["sku"] = m.group(1).strip()
    if not result.get("sku"):
        for el in soup.select(".gen-c2"):
            code = el.get_text(strip=True)
            if code:
                result["sku"] = code
                break
    leadtime_el = soup.select_one(".leadtime")
    if leadtime_el:
        m = re.search(r"Ready Stock:\s*(\d+)", leadtime_el.get_text())
        if m:
            try:
                qty = int(m.group(1))
                result["available_qty"] = qty
                result["available"] = qty > 0
            except ValueError:
                pass
    if result.get("available") is None:
        result["available"] = True
    tiers: list[TierPrice] = []
    for row in soup.select(".panel-default .panel-body .row"):
        cols = row.select(".col-xs-6")
        if len(cols) == 2:
            qty_text = cols[0].get_text(strip=True).rstrip(":")
            price_text = cols[1].get_text(strip=True)
            m = re.match(r"(\d+)\s*[-–]\s*(\d+)\+?", qty_text)
            if m:
                min_q = int(m.group(1))
                try:
                    max_q = int(m.group(2).rstrip("+"))
                except ValueError:
                    max_q = None
                price_val = _parse_price(price_text)
                if price_val:
                    tiers.append(TierPrice(min_qty=min_q, max_qty=max_q, price=price_val, raw_text=price_text))
            else:
                m = re.match(r"(\d+)\+", qty_text)
                if m:
                    price_val = _parse_price(price_text)
                    if price_val:
                        tiers.append(TierPrice(min_qty=int(m.group(1)), max_qty=None, price=price_val, raw_text=price_text))
    if tiers:
        result["tiered_pricing"] = tiers
    specs = {}
    gen_rows = soup.select(".gen .row[class*='gen-']")
    if not gen_rows:
        gen_rows = soup.select("[class*='gen-odd'],[class*='gen-even']")
    for row in gen_rows:
        c1 = row.select_one(".gen-c1")
        c2 = row.select_one(".gen-c2")
        if c1 and c2:
            key = c1.get_text(strip=True).rstrip(":")
            val = c2.get_text(strip=True)
            if key and val:
                specs[key] = val
    if specs:
        result["scraped_specs"] = specs
    return result


def _parse_element14(soup: BeautifulSoup) -> dict:
    result = {}
    json_ld_items = _extract_json_ld(soup)
    result.update(_extract_from_json_ld(json_ld_items))
    meta = _extract_meta_tags(soup)
    for key in ["price", "currency", "sku", "title"]:
        if not result.get(key) and meta.get(key):
            result[key] = meta[key]

    # Title from h1
    h1 = soup.find("h1")
    if h1:
        result["title"] = h1.get_text(strip=True)

    # Price from element14/farnell patterns
    for sel in [".price .amount", ".price-value", ".product-price .price",
                ".price-current", "[data-price]", ".product__cost .price"]:
        el = soup.select_one(sel)
        if el:
            val = _parse_price(el.get_text(strip=True))
            if val:
                result["price"] = val
                result["currency"] = result.get("currency") or "INR"
                result["raw_text"] = el.get_text(strip=True)
                break
    if not result.get("price"):
        for sel in [".product-price-block .price-current", ".price-block .price",
                    ".cost-block .value", ".product-cost .value"]:
            el = soup.select_one(sel)
            if el:
                val = _parse_price(el.get_text(strip=True))
                if val:
                    result["price"] = val
                    result["currency"] = result.get("currency") or "INR"
                    result["raw_text"] = el.get_text(strip=True)
                    break

    # SKU from dp/XXXXXX in URL is handled via the request, but also try page elements
    if not result.get("sku"):
        for sel in [".sku", ".product-code", ".part-number", "[itemprop='sku']",
                    ".product-number", ".stock-number", ".prod-code"]:
            el = soup.select_one(sel)
            if el:
                sku = el.get_text(strip=True)
                if sku and sku != "N/A":
                    result["sku"] = sku
                    break
    if not result.get("sku"):
        m = re.search(r"/dp/(\d+)", soup.get_text())
        if m:
            result["sku"] = m.group(1)

    # MPN / Manufacturer Part Number
    for sel in [".manufacturer-part-number", ".mfr-part-number", ".mpn",
                "[itemprop='mpn']", ".manufacturer .value"]:
        el = soup.select_one(sel)
        if el:
            mpn = el.get_text(strip=True)
            if mpn and mpn != "N/A":
                result["mpn"] = mpn
                break
    if not result.get("mpn"):
        m = re.search(r"(?:Mfr\.?\s*(?:Part|No|#)|Manufacturer\s*(?:Part|No))\s*:?\s*(\S+)", soup.get_text(), re.I)
        if m:
            result["mpn"] = m.group(1).strip().rstrip(".,;:]})")

    # Datasheet URL
    for a in soup.find_all("a", href=re.compile(r"\.pdf$", re.I)):
        href = a.get("href", "")
        text = (a.get_text(strip=True) or "").lower()
        if "datasheet" in text or "data sheet" in text or "data_sheet" in text:
            if href.startswith("http"):
                result["datasheet_url"] = href
            elif href.startswith("/"):
                result["datasheet_url"] = "https://in.element14.com" + href
            else:
                result["datasheet_url"] = href
            break
    if not result.get("datasheet_url"):
        for sel in [".datasheet a", ".document a", ".tech-doc a", ".product-documents a",
                    "[class*='datasheet'] a", "[class*='document'] a"]:
            a = soup.select_one(sel)
            if a and a.get("href"):
                href = a["href"]
                if "datasheet" in (a.get_text(strip=True) or "").lower():
                    if href.startswith("http"):
                        result["datasheet_url"] = href
                    elif href.startswith("//"):
                        result["datasheet_url"] = "https:" + href
                    elif href.startswith("/"):
                        result["datasheet_url"] = "https://in.element14.com" + href
                    else:
                        result["datasheet_url"] = href
                    break

    # ─── Extract ALL technical specifications ──────────────────
    specs: dict[str, str] = {}

    # Strategy 1: element14/Farnell product-attribute-table
    for table in soup.select("table.product-attribute-table, table.tech-specs, table.specifications, table.attributes"):
        rows = table.find_all("tr")
        for row in rows:
            cells = row.find_all(["td", "th"])
            if len(cells) >= 2:
                key = cells[0].get_text(strip=True)
                val = cells[1].get_text(strip=True)
                if key and val:
                    specs[key] = val

    # Strategy 2: attribute rows with label/value classes
    for row in soup.select(".attribute-row, .spec-row, .product-attribute, [class*='attr']"):
        label = row.select_one(".label, .attr-label, .spec-label, [class*='label']")
        value = row.select_one(".value, .attr-value, .spec-value, [class*='value']")
        if label and value:
            key = label.get_text(strip=True)
            val = value.get_text(strip=True)
            if key and val:
                specs[key] = val

    # Strategy 3: definition lists
    for dl in soup.select("dl.product-attributes, dl.specs, dl.attributes"):
        for dt, dd in zip(dl.find_all("dt"), dl.find_all("dd")):
            key = dt.get_text(strip=True)
            val = dd.get_text(strip=True)
            if key and val:
                specs[key] = val

    # Strategy 4: structured divs with data-label/data-value attrs
    for div in soup.select("[data-label][data-value], [data-attr][data-val]"):
        key = div.get("data-label") or div.get("data-attr") or ""
        val = div.get("data-value") or div.get("data-val") or ""
        if key and val:
            specs[key] = val

    # Strategy 5: two-column layout divs
    for pair in soup.select(".col-label + .col-value, .spec-label + .spec-value"):
        label_el = pair.find_previous_sibling()
        value_el = pair
        if label_el and value_el:
            key = label_el.get_text(strip=True)
            val = value_el.get_text(strip=True)
            if key and val:
                specs[key] = val

    # Strategy 6: table with attribute layout common on distributor sites
    for table in soup.find_all("table"):
        rows = table.find_all("tr")
        if len(rows) < 2:
            continue
        pairs = []
        for row in rows:
            cells = row.find_all(["td", "th"])
            if len(cells) >= 2:
                key = cells[0].get_text(strip=True)
                val = cells[1].get_text(strip=True)
                if key and val and len(key) < 100 and len(val) < 200:
                    pairs.append((key, val))
        if len(pairs) >= 4:
            specs.update(dict(pairs))

    if specs:
        result["scraped_specs"] = specs

    # Availability
    if result.get("available") is None:
        avail_el = soup.select_one(".stock, .availability, [class*='stock'], [class*='availability']")
        if avail_el:
            text = avail_el.get_text(strip=True).lower()
            result["available"] = "in stock" in text or "available" in text

    # Stock quantity
    for sel in [".stock-count", ".availability-count", ".qty-in-stock"]:
        el = soup.select_one(sel)
        if el:
            m = re.search(r"(\d+)", el.get_text(strip=True))
            if m:
                result["available_qty"] = int(m.group(1))
                break

    return result


SITE_PARSERS = [
    SiteParser("ktron", ["ktron.in"], _parse_ktron),
    SiteParser("robu", ["robu.in"], _parse_robu),
    SiteParser("techtonics", ["techtonics.in"], _parse_techtonics),
    SiteParser("sunrom", ["sunrom.com"], _parse_sunrom),
    SiteParser("element14", ["element14.com", "element14.in", "farnell.com", "newark.com"], _parse_element14),
]


# ─── Fetch strategies ─────────────────────────────────────

async def _fetch_httpx(url: str) -> tuple[str | None, int | None]:
    try:
        async with httpx.AsyncClient(timeout=25, follow_redirects=True, verify=False) as client:
            resp = await client.get(url, headers=BROWSER_HEADERS)
            resp.raise_for_status()
            return resp.text, None
    except httpx.HTTPStatusError as e:
        return None, e.response.status_code
    except httpx.TimeoutException:
        return None, 504
    except Exception as e:
        import traceback
        print(f"[SCRAPER] httpx unexpected error: {e}\n{traceback.format_exc()}", flush=True)
        return None, 400


async def _fetch_playwright(url: str) -> str | None:
    """Run Playwright in a subprocess (avoids event loop conflicts)."""
    global _last_scrape_error
    if not PLAYWRIGHT_AVAILABLE:
        return None

    def _run() -> str | None:
        import subprocess
        worker = os.path.join(os.path.dirname(__file__), "scraper_worker.py")
        try:
            proc = subprocess.Popen(
                [sys.executable, worker, url],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
            stdout, stderr = proc.communicate(timeout=180)
            if proc.returncode != 0:
                err_text = stderr.decode(errors="replace")[:500] if stderr else "no stderr"
                print(f"[SCRAPER] Worker exit={proc.returncode} err={err_text}", flush=True)
                _last_scrape_error = f"playwright worker exited ({proc.returncode}): {err_text}"
                return None
            stdout_str = stdout.decode(errors="replace")
            data = json.loads(stdout_str)
            html = data.get("html")
            err = data.get("error")
            if not html:
                print(f"[SCRAPER] Worker returned no HTML. error={err}", flush=True)
                _last_scrape_error = err or "playwright worker returned no html"
            return html
        except Exception as e:
            import traceback
            tb = traceback.format_exc()
            print(f"[SCRAPER] _fetch_playwright exception: {e}\n{tb}", flush=True)
            _last_scrape_error = f"playwright subprocess error: {e}"
            return None

    return await asyncio.to_thread(_run)


def _fetch_with_scrapling(url: str, timeout_sec: int = 120) -> str | None:
    global _last_scrape_error
    page = None
    try:
        session = _get_scrapling_session()
        if session is None:
            _last_scrape_error = "scrapling session not available"
            return None
        page = session.context.new_page()
        try:
            page.goto(url, timeout=timeout_sec * 1000)
        except Exception:
            pass
        try:
            page.wait_for_load_state("networkidle", timeout=45000)
        except Exception:
            pass
        page.wait_for_timeout(8000)
        html = page.content()
        if html and len(html) > 500 and 'Just a moment' not in html:
            return html
        _last_scrape_error = "scrapling returned empty or challenge page"
        return None
    except Exception as e:
        _last_scrape_error = f"scrapling error: {e}"
        return None
    finally:
        if page:
            try:
                page.close()
            except Exception:
                pass


def _picker_for(url: str) -> Callable[[BeautifulSoup], dict]:
    for parser in SITE_PARSERS:
        if parser.matches(url):
            return parser.parse
    return _parse_generic


# ─── Router ────────────────────────────────────────────────

router = APIRouter(prefix="/scraper", tags=["Scraper"])


# ─── Shared internal scrape logic ──────────────────────────────

async def _scrape_url(url: str, extract_tiers: bool = True, use_cache: bool = True) -> dict | None:
    """Internal: scrape a URL and return the result dict (None on failure)."""
    global _last_scrape_error
    fail = None
    if not url.startswith("http://") and not url.startswith("https://"):
        url = "https://" + url

    cached = _get_cached(url) if use_cache else None
    if cached:
        return cached

    picker = _picker_for(url)

    html, status_code = await _fetch_httpx(url)
    if status_code == 403 and PLAYWRIGHT_AVAILABLE:
        _last_scrape_error = f"httpx got 403, trying playwright (path={_CHROMIUM_PATH})"
        pw_html = await _fetch_playwright(url)
        if pw_html:
            html = pw_html

    # Scrapling fallback (bypasses Cloudflare etc) — try if no real content yet
    no_real_html = not html or len(html) < 500 or 'Just a moment' in html
    if no_real_html and SCRAPLING_AVAILABLE:
        _last_scrape_error = "trying scrapling stealth fetcher"
        sc_html = await asyncio.to_thread(_fetch_with_scrapling, url)
        if sc_html:
            html = sc_html
        elif not html:
            _last_scrape_error = _last_scrape_error or "scrapling returned no html"

    if not html:
        _last_scrape_error = _last_scrape_error or "no html after all fetch attempts"
        return None

    if not html:
        _last_scrape_error = _last_scrape_error or "no html after all fetch attempts"
        return None

    soup = BeautifulSoup(html, "lxml")
    result = picker(soup)
    if result.get("price") is None:
        _last_scrape_error = f"parser '{picker.__name__}' found no price"

    # Fallback SKU extraction if the picker didn't find one
    if not result.get("sku") and not result.get("mpn"):
        skus = _extract_sku_patterns(soup)
        if skus:
            result["sku"] = skus[0]
            if len(skus) > 1:
                result["mpn"] = skus[1]

    # Generic specs/datasheet fallback (if parser didn't provide them)
    if not result.get("scraped_specs"):
        specs: dict[str, str] = {}
        for table in soup.select("table.product-attribute-table, table.tech-specs, table.specifications, table.attributes"):
            rows = table.find_all("tr")
            for row in rows:
                cells = row.find_all(["td", "th"])
                if len(cells) >= 2:
                    key = cells[0].get_text(strip=True)
                    val = cells[1].get_text(strip=True)
                    if key and val:
                        specs[key] = val
        for row in soup.select(".attribute-row, .spec-row, .product-attribute, [class*='attr']"):
            label = row.select_one(".label, .attr-label, .spec-label, [class*='label']")
            value = row.select_one(".value, .attr-value, .spec-value, [class*='value']")
            if label and value:
                key = label.get_text(strip=True)
                val = value.get_text(strip=True)
                if key and val:
                    specs[key] = val
        for dl in soup.select("dl.product-attributes, dl.specs, dl.attributes"):
            for dt, dd in zip(dl.find_all("dt"), dl.find_all("dd")):
                key = dt.get_text(strip=True)
                val = dd.get_text(strip=True)
                if key and val:
                    specs[key] = val
        for div in soup.select("[data-label][data-value], [data-attr][data-val]"):
            key = div.get("data-label") or div.get("data-attr") or ""
            val = div.get("data-value") or div.get("data-val") or ""
            if key and val:
                specs[key] = val
        for table in soup.find_all("table"):
            rows = table.find_all("tr")
            if len(rows) < 2:
                continue
            # Skip pricing/tier tables
            all_text = table.get_text(strip=True).lower()
            if any(kw in all_text for kw in ["add to cart", "unit price", "total price"]):
                continue
            first_row_text = rows[0].get_text(strip=True).lower() if rows else ''
            if any(kw in first_row_text for kw in ["min", "qty", "quantity", "price", "discount", "range"]):
                continue
            header_texts = [th.get_text(strip=True).lower() for th in rows[0].find_all("th")] if rows[0].find_all("th") else []
            if any(h in header_texts for h in ["min", "qty", "quantity", "price", "discount"]):
                continue
            pairs = []
            for row in rows:
                cells = row.find_all(["td", "th"])
                if len(cells) >= 2:
                    key = cells[0].get_text(strip=True)
                    val = cells[1].get_text(strip=True)
                    if key and val and len(key) < 100 and len(val) < 200:
                        pairs.append((key, val))
            if len(pairs) >= 4:
                specs.update(dict(pairs))
        if specs:
            result["scraped_specs"] = specs

    if not result.get("datasheet_url"):
        for a in soup.find_all("a", href=re.compile(r"\.pdf$", re.I)):
            href = a.get("href", "")
            text = (a.get_text(strip=True) or "").lower()
            if "datasheet" in text or "data sheet" in text:
                if href.startswith("http"):
                    result["datasheet_url"] = href
                elif href.startswith("//"):
                    result["datasheet_url"] = "https:" + href
                elif href.startswith("/"):
                    domain_match = re.search(r"https?://[^/]+", html)
                    base = domain_match.group(0) if domain_match else ""
                    result["datasheet_url"] = base + href
                else:
                    result["datasheet_url"] = href
                break
        if not result.get("datasheet_url"):
            for sel in [".datasheet a", ".document a", ".tech-doc a", "[class*='datasheet'] a"]:
                a = soup.select_one(sel)
                if a and a.get("href"):
                    href = a["href"]
                    if "datasheet" in (a.get_text(strip=True) or "").lower():
                        if href.startswith("http"):
                            result["datasheet_url"] = href
                        elif href.startswith("//"):
                            result["datasheet_url"] = "https:" + href
                        elif href.startswith("/"):
                            domain_match = re.search(r"https?://[^/]+", html)
                            base = domain_match.group(0) if domain_match else ""
                            result["datasheet_url"] = base + href
                        else:
                            result["datasheet_url"] = href
                        break

    tiered: list[TierPrice] = []
    if extract_tiers:
        raw_tiers = result.get("tiered_pricing") or _extract_tiered_pricing(soup)
        if raw_tiers:
            raw_tiers.sort(key=lambda t: t.min_qty or 0)
            tiered = raw_tiers
            if not result.get("price") and raw_tiers:
                result["price"] = raw_tiers[0].price
                result["raw_text"] = raw_tiers[0].raw_text

    # Stock quantity
    available_qty = result.get("available_qty") if "available_qty" in result else (_extract_stock_qty(soup) if result.get("available") is not False else None)

    response = ScrapeResponse(
        price=result.get("price"),
        currency=result.get("currency") or "INR",
        raw_text=result.get("raw_text"),
        sku=result.get("sku"),
        mpn=result.get("mpn"),
        tiered_pricing=tiered,
        available=result.get("available"),
        available_qty=available_qty,
        title=result.get("title"),
        datasheet_url=result.get("datasheet_url"),
        scraped_specs=result.get("scraped_specs", {}),
        success=result.get("price") is not None,
    ).model_dump()

    if response["success"]:
        _set_cache(url, response)

    return response

# Store last scrape error for diagnostics
_last_scrape_error: str | None = None


@router.post("/price", response_model=ScrapeResponse)
async def scrape_price(
    payload: ScrapeRequest,
    current_user: Any = Depends(get_current_user),
):
    global _last_scrape_error
    _last_scrape_error = None
    result = await _scrape_url(payload.url.strip(), payload.extract_tiers, use_cache=not payload.refresh)
    if not result or not result.get("success"):
        detail = _last_scrape_error or "Could not extract data from URL."
        raise HTTPException(status_code=502, detail=detail)
    return ScrapeResponse(**result)


# ─── Bulk update ───────────────────────────────────────────────

BULK_STATUS: dict[str, Any] = {
    "running": False,
    "total": 0,
    "done": 0,
    "succeeded": 0,
    "failed": 0,
    "current": "",
    "results": [],
}


async def _run_bulk_update():
    """Background task: iterate all component_vendors with part_link and update prices in parallel."""
    BULK_STATUS.update(running=True, total=0, done=0, succeeded=0, failed=0, current="", results=[])
    try:
        async with AsyncSessionLocal() as db:
            rows = (await db.execute(text("""
                SELECT cv.id, cv.component_id, cv.vendor_id, cv.part_link, v.name AS vendor_name,
                       c.attributes->>'Identifier / Name' AS component_name
                FROM component_vendors cv
                JOIN vendors v ON v.id = cv.vendor_id
                JOIN components c ON c.id = cv.component_id
                WHERE cv.part_link IS NOT NULL AND cv.part_link != ''
            """))).fetchall()

        BULK_STATUS["total"] = len(rows)

        sem = asyncio.Semaphore(1)

        async def _process_one(row):
            entry_id, component_id, vendor_id, part_link, vendor_name, component_name = row
            BULK_STATUS["current"] = component_name or vendor_name
            async with sem:
                try:
                    result_data = await _scrape_url(part_link.strip(), use_cache=False)
                except Exception:
                    result_data = None

            if result_data:
                price = result_data.get("price")
                currency = result_data.get("currency")
                datasheet_url = result_data.get("datasheet_url")
                sku = result_data.get("sku") or result_data.get("mpn")
                scraped_specs = result_data.get("scraped_specs", {}) or {}
                tiers = result_data.get("tiered_pricing", [])
                tier_list = [
                    {"from": t.get("min_qty"), "to": t.get("max_qty"), "price": str(t["price"])}
                    for t in tiers if t.get("price") is not None
                ]
                tiers_json = json.dumps(tier_list) if tier_list else None
                has_data = price is not None or sku or datasheet_url or tier_list
                if has_data:
                    try:
                        async with AsyncSessionLocal() as db:
                            await db.execute(
                                text("""
                                    UPDATE component_vendors SET
                                        unit_price = :price,
                                        currency = COALESCE(:currency, currency),
                                        pricing_tiers = CASE WHEN :tiers IS NOT NULL THEN CAST(:tiers AS jsonb) ELSE pricing_tiers END,
                                        datasheet_url = COALESCE(:datasheet_url, datasheet_url),
                                        vendor_part_number = COALESCE(:vendor_part_number, vendor_part_number),
                                        updated_at = NOW()
                                    WHERE id = :id
                                """),
                                {
                                    "price": price,
                                    "currency": currency,
                                    "tiers": tiers_json,
                                    "datasheet_url": datasheet_url,
                                    "vendor_part_number": sku,
                                    "id": entry_id,
                                },
                            )
                            await db.commit()
                    except Exception as e:
                        logger.exception("Failed to save scraped data for entry %s: %s", entry_id, e)
                        BULK_STATUS["failed"] += 1
                        BULK_STATUS["results"].append({
                            "entry_id": str(entry_id),
                            "component_name": component_name,
                            "vendor_name": vendor_name,
                            "price": None,
                            "success": False,
                            "error": str(e),
                        })
                        BULK_STATUS["done"] += 1
                        return
                    BULK_STATUS["succeeded"] += 1
                    BULK_STATUS["results"].append({
                        "entry_id": str(entry_id),
                        "component_name": component_name,
                        "vendor_name": vendor_name,
                        "price": price,
                        "sku": sku,
                        "success": True,
                    })
                else:
                    BULK_STATUS["failed"] += 1
                    BULK_STATUS["results"].append({
                        "entry_id": str(entry_id),
                        "component_name": component_name,
                        "vendor_name": vendor_name,
                        "price": None,
                        "success": False,
                        "error": "Scrape returned no usable data",
                    })
            else:
                BULK_STATUS["failed"] += 1
                BULK_STATUS["results"].append({
                    "entry_id": str(entry_id),
                    "component_name": component_name,
                    "vendor_name": vendor_name,
                    "price": None,
                    "success": False,
                    "error": "Scrape failed",
                })
            BULK_STATUS["done"] += 1

        await asyncio.gather(*[_process_one(row) for row in rows])
    except Exception as e:
        logger.exception("Bulk update failed: %s", e)
    finally:
        BULK_STATUS["running"] = False


@router.post("/bulk-update")
async def bulk_update(
    background_tasks: BackgroundTasks,
    current_user: Any = Depends(get_current_user),
):
    if BULK_STATUS["running"]:
        raise HTTPException(status_code=409, detail="Bulk update already running.")
    background_tasks.add_task(_run_bulk_update)
    return {"message": "Bulk update started.", "total": BULK_STATUS["total"]}


@router.get("/bulk-update/status")
async def bulk_update_status(
    current_user: Any = Depends(get_current_user),
):
    return dict(BULK_STATUS)
