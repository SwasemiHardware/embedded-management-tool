import jwt
import os
from datetime import datetime, timedelta
from dotenv import load_dotenv
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'


# Load .env file
load_dotenv()

# JWT Configuration
JWT_SECRET = os.getenv("JWT_SECRET")
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_MINUTES = 60 * 24  # 24 hours


def create_jwt(payload: dict) -> str:
    """Generate a JWT token with expiration."""
    try:
        payload["exp"] = datetime.utcnow() + timedelta(minutes=JWT_EXPIRATION_MINUTES)
        token = jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)
        return token
    except Exception as e:
        print(f"❌ Failed to create JWT: {e}")
        raise

