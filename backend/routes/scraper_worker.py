"""
Standalone Playwright scraper worker.
Called as subprocess by the main scraper when httpx fails (Cloudflare etc).
Avoids Windows event loop issues by running in its own process.
"""
import sys, json, asyncio, os
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'


# ─── Set browser path BEFORE playwright import ─────────────────
for _path in [r"D:\playwright-browsers",
              os.path.join(os.path.expanduser("~"), "AppData", "Local", "ms-playwright")]:
    if os.path.isdir(_path):
        try:
            if any(f.startswith("chromium") for f in os.listdir(_path) if os.path.isdir(os.path.join(_path, f))):
                os.environ["PLAYWRIGHT_BROWSERS_PATH"] = _path
                break
        except OSError:
            continue

from playwright.async_api import async_playwright

TARGET_URL = sys.argv[1] if len(sys.argv) > 1 else ""


async def scrape():
    result = {"html": None, "error": None}
    try:
        async with async_playwright() as pw:
            browser = await pw.chromium.launch(
                headless=True,
                args=[
                    "--no-sandbox",
                    "--disable-blink-features=AutomationControlled",
                    "--no-first-run",
                    "--no-default-browser-check",
                    "--disable-breakpad",
                    "--disable-component-update",
                    "--disable-background-networking",
                    "--disable-sync",
                    "--disable-extensions",
                    "--disable-field-trial-config",
                    "--disable-features=ChromeWhatsNewUI",
                    "--disable-features=TranslateUI",
                    "--disable-features=InterestFeedContentSuggestions",
                ],
            )
            context = await browser.new_context(
                user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
                viewport={"width": 1920, "height": 1080},
                locale="en-US",
                timezone_id="Asia/Kolkata",
            )
            page = await context.new_page()
            await page.add_init_script("""
                Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
                Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
                Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
            """)
            # Block only images/fonts/media — keep stylesheets+JS for Cloudflare challenge
            await page.route("**/*", lambda route: route.abort()
                if route.request.resource_type in ("image", "font", "media")
                else route.continue_())
            await page.goto(TARGET_URL, wait_until="load", timeout=120000)
            # Wait up to 90s for Cloudflare challenge to pass (title will change from "Just a moment...")
            try:
                await page.wait_for_function(
                    "document.title.toLowerCase().indexOf('just a moment') === -1",
                    timeout=90000
                )
            except Exception:
                pass
            try:
                await page.wait_for_load_state("networkidle", timeout=30000)
            except Exception:
                pass
            await page.wait_for_timeout(5000)
            result["html"] = await page.content()
            await browser.close()
    except Exception as e:
        result["error"] = str(e)
    return result


if __name__ == "__main__":
    try:
        output = asyncio.run(scrape())
        print(json.dumps(output))
    except Exception as e:
        print(json.dumps({"html": None, "error": str(e)}), file=sys.stderr)
        print(json.dumps({"html": None, "error": str(e)}))
        sys.exit(1)
