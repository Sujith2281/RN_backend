from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
import numpy as np
import faiss
import os
import requests

from app.database import get_db
from app.utils.dependencies import get_current_user
from app.models.users import User
from app.models.document import Document
from app.models.chunk import Chunk
from app.services.embedding import model
from app.config import settings

router = APIRouter(prefix="/chat", tags=["Chat"])

from pydantic import BaseModel

class ChatRequest(BaseModel):
    document_id: int
    question: str

@router.get("/documents")
def get_documents(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """List all documents for the authenticated user"""
    documents = db.query(Document).filter(
        Document.user_id == current_user.id
    ).all()
    
    return [
        {
            "id": doc.id,
            "filename": doc.filename,
            "created_at": doc.created_at
        }
        for doc in documents
    ]

@router.delete("/documents/{document_id}")
def delete_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Delete a document and all associated files and chunks"""
    doc = db.query(Document).filter(
        Document.id == document_id,
        Document.user_id == current_user.id
    ).first()

    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    # 🔹 Delete uploaded file
    if os.path.exists(doc.file_path):
        os.remove(doc.file_path)

    # 🔹 Delete FAISS index file
    if os.path.exists(doc.faiss_index_path):
        os.remove(doc.faiss_index_path)

    # 🔹 Delete all chunks from DB
    db.query(Chunk).filter(Chunk.document_id == document_id).delete()

    # 🔹 Delete document from DB
    db.delete(doc)
    db.commit()

    return {"message": "Document deleted successfully"}

@router.post("/")
def chat(
    req: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    doc = db.query(Document).filter(
        Document.id == req.document_id,
        Document.user_id == current_user.id
    ).first()

    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    if not os.path.exists(doc.faiss_index_path):
        raise HTTPException(status_code=404, detail="FAISS index missing")

    index = faiss.read_index(doc.faiss_index_path)

    query_embedding = model.encode([req.question])
    query_embedding = np.array(query_embedding).astype("float32")

    k = 5
    distances, indices = index.search(query_embedding, k)

    # 🔹 collect chunks
    chunk_texts = []

    for idx in indices[0]:
        chunk = db.query(Chunk).filter(
            Chunk.document_id == req.document_id,
            Chunk.chunk_index == int(idx)
        ).first()

        if chunk:
            chunk_texts.append(chunk.content)

    # ✅ NOW OUTSIDE LOOP (IMPORTANT FIX)
    context = "\n\n".join(chunk_texts)

    prompt = f"""
You are a question-answering system.

Instructions:
- Use ONLY the context below.
- Each context chunk may or may not be relevant.
- Identify the most relevant parts before answering.
- If no relevant information is found, say "I don't know".
- Do NOT guess.

Context:
{context}

Question:
{req.question}

Answer:
"""

    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key={settings.GEMINI_API_KEY}"

    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt}
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.6
        }
    }
    print(payload)
    response = requests.post(url, json=payload)
    result = response.json()

    try:
        answer = result["candidates"][0]["content"]["parts"][0]["text"]
        print("===========================")
        print("model Raw Response:", result)
    except:
        answer = "Error generating response"

    return {
        "question": req.question,
        "answer": answer,
        "chunks_used": len(chunk_texts)
    }