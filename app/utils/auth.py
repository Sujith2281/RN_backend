from passlib.context import CryptContext
from datetime import datetime, timedelta
from jose import jwt

from app.config import settings

# password hashing
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def hash_password(password: str):
    #password = password.encode("utf-8")[:72]
    return pwd_context.hash(password)

def verify_password(plain, hashed):
    #plain = plain.encode("utf-8")[:72]
    return pwd_context.verify(plain, hashed)


# JWT token creation
def create_access_token(data: dict):
    to_encode = data.copy()

    expire = datetime.utcnow() + timedelta(
        minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )

    to_encode.update({"exp": expire})

    return jwt.encode(
        to_encode,
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM
    )


from jose import JWTError

def verify_token(token: str):
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )
        return payload
    except JWTError:
        return None