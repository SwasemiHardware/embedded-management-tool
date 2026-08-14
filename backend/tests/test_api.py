import os
import uuid
import pytest
from httpx import AsyncClient
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'


# Since we use git commands during file operations, let's ensure we can mock or safely run them.
# The app actually runs the system git command. So git operations will run on the local git repo.

@pytest.mark.asyncio
async def test_full_workflow(client: AsyncClient):
    # 1. Signup a new user
    suid = uuid.uuid4().hex[:8]
    username = f"user_{suid}"
    password = "Password123!"
    
    signup_resp = await client.post(
        "/api/auth/signup",
        json={"username": username, "password": password, "email": f"{username}@example.com"}
    )
    assert signup_resp.status_code in (200, 201)
    
    # 2. Login
    login_resp = await client.post(
        "/api/auth/login",
        json={"username": username, "password": password}
    )
    assert login_resp.status_code == 200
    token = login_resp.json().get("access_token")
    assert token is not None
    headers = {"Authorization": f"Bearer {token}"}
    
    # 3. Create a test product
    product_name = f"Test Product {suid}"
    product_resp = await client.post(
        "/products/",
        json={"name": product_name, "description": "Integration test product", "attributes": {}},
        headers=headers
    )
    assert product_resp.status_code == 201
    product_id = product_resp.json()["id"]
    
    # Create local temporary test files
    os.makedirs("test_subfolder", exist_ok=True)
    with open("test_hardware.pdf", "wb") as f:
        f.write(b"fake pdf hardware")
    with open("test_firmware.hex", "wb") as f:
        f.write(b"fake firmware hex")
    with open("test_subfolder/mech.step", "wb") as f:
        f.write(b"fake step mechanical")
        
    try:
        # 4. Upload files
        # Upload hardware (root)
        with open("test_hardware.pdf", "rb") as f:
            upload_hw = await client.post(
                f"/products/{product_id}/files/upload/hardware",
                files={"file": ("test_hardware.pdf", f, "application/pdf")},
                headers=headers
            )
        assert upload_hw.status_code == 201
        hw_id = upload_hw.json()["id"]
        
        # Upload firmware with directory
        with open("test_firmware.hex", "rb") as f:
            upload_fw = await client.post(
                f"/products/{product_id}/files/upload/firmware",
                files={"file": ("test_firmware.hex", f, "application/octet-stream")},
                data={"directory": "v1/bootloader"},
                headers=headers
            )
        assert upload_fw.status_code == 201
        fw_id = upload_fw.json()["id"]
        
        # Upload mechanical with nested directory
        with open("test_subfolder/mech.step", "rb") as f:
            upload_mech = await client.post(
                f"/products/{product_id}/files/upload/mechanical",
                files={"file": ("mech.step", f, "application/octet-stream")},
                data={"directory": "cad/enclosure"},
                headers=headers
            )
        assert upload_mech.status_code == 201
        mech_id = upload_mech.json()["id"]
        
        # 5. List files
        list_resp = await client.get(f"/products/{product_id}/files", headers=headers)
        assert list_resp.status_code == 200
        files = list_resp.json()
        assert len(files) == 3
        
        # 6. Download files
        for name, fid, expected_content in [
            ("hardware", hw_id, b"fake pdf hardware"),
            ("firmware", fw_id, b"fake firmware hex"),
            ("mechanical", mech_id, b"fake step mechanical")
        ]:
            dl_resp = await client.get(f"/products/files/download/{fid}", headers=headers)
            assert dl_resp.status_code == 200
            assert dl_resp.content == expected_content
            
        # 7. Delete firmware
        del_resp = await client.delete(f"/products/files/{fw_id}", headers=headers)
        assert del_resp.status_code == 200
        
        # 8. Verify firmware is gone
        verify_resp = await client.get(f"/products/files/download/{fw_id}", headers=headers)
        assert verify_resp.status_code == 404
        
    finally:
        # Clean up database product
        del_prod_resp = await client.delete(f"/products/{product_id}", headers=headers)
        assert del_prod_resp.status_code == 200
        
        # Clean up local temporary test files
        if os.path.exists("test_hardware.pdf"):
            os.remove("test_hardware.pdf")
        if os.path.exists("test_firmware.hex"):
            os.remove("test_firmware.hex")
        if os.path.exists("test_subfolder/mech.step"):
            os.remove("test_subfolder/mech.step")
        if os.path.exists("test_subfolder"):
            os.rmdir("test_subfolder")
