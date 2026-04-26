from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from app.database import Base, engine
from app.models import users, document, chunk  # important import
from app.routes import auth,upload,chat
import os

app = FastAPI(title="RAG Backend")

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Create database tables
Base.metadata.create_all(bind=engine)

# Include API routes (without prefix - keep original routes)
app.include_router(auth.router)
app.include_router(upload.router)
app.include_router(chat.router)

# Mount static files
public_dir = os.path.join(os.path.dirname(__file__), "..", "public")
if os.path.exists(public_dir):
    app.mount("/static", StaticFiles(directory=public_dir), name="static")

# Serve index.html for root path
@app.get("/")
async def root():
    index_path = os.path.join(public_dir, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path, media_type="text/html")
    return {"message": "API is running"}



from app.utils.dependencies import get_current_user
from app.models.users import User

@app.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    return {
        "id": current_user.id,
        "email": current_user.email
    }

from app.config import settings

@app.get("/config-check")
def config_check():
    return {
        "db_url": settings.DATABASE_URL,
        "has_secret": settings.SECRET_KEY is not None
    }