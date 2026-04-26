from fastapi import APIRouter, UploadFile, File, Depends
from sqlalchemy.orm import Session
import os

from app.database import get_db
from app.models.document import Document
from app.utils.dependencies import get_current_user
from app.models.users import User

from app.services.file_processer import extract_text, chunk_text
from app.services.embedding import get_embeddings
from app.services.faiss_service import create_faiss_index
from app.models.chunk import Chunk

router = APIRouter(prefix="/upload", tags=["Upload"])



# @router.post("/")
# def upload_file(
#     file: UploadFile = File(...),
#     db: Session = Depends(get_db),
#     current_user: User = Depends(get_current_user)
# ):
#     # create uploads folder if not exists
#     os.makedirs("data/uploads", exist_ok=True)

#     file_path = f"data/uploads/{file.filename}"

#     # save file
#     with open(file_path, "wb") as f:
#         f.write(file.file.read())

#     # create empty FAISS path (we'll fill later)
#     faiss_path = f"data/faiss_indexes/{file.filename}.index"

#     document = Document(
#         user_id=current_user.id,
#         filename=file.filename,
#         file_path=file_path,
#         faiss_index_path=faiss_path
#     )

#     db.add(document)
#     db.commit()
#     db.refresh(document)

#     return {
#         "message": "File uploaded",
#         "document_id": document.id
#     }

@router.post("")
def upload_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    import os

    os.makedirs("data/uploads", exist_ok=True)
    os.makedirs("data/faiss_indexes", exist_ok=True)

    file_path = f"data/uploads/{file.filename}"

    # save file
    with open(file_path, "wb") as f:
        f.write(file.file.read())

    # create document entry FIRST (without faiss_path)
    document = Document(
        user_id=current_user.id,
        filename=file.filename,
        file_path=file_path,
        faiss_index_path=""  # placeholder
    )

    db.add(document)
    db.commit()
    db.refresh(document)

    # NOW use document.id for unique faiss path
    faiss_path = f"data/faiss_indexes/doc_{document.id}.index"
    document.faiss_index_path = faiss_path
    db.commit()

    # 🔹 STEP 1: Extract text
    text = extract_text(file_path)

    # 🔹 STEP 2: Chunk text
    chunks = chunk_text(text)

    # 🔹 STEP 3: Generate embeddings
    embeddings = get_embeddings(chunks)

    # 🔹 STEP 4: Store chunks in DB
    for idx, chunk in enumerate(chunks):
        db_chunk = Chunk(
            document_id=document.id,
            chunk_index=idx,
            content=chunk
        )
        db.add(db_chunk)

    db.commit()

    # 🔹 STEP 5: Create FAISS index
    create_faiss_index(embeddings, faiss_path)

    return {
        "message": "File processed successfully",
        "chunks": len(chunks),
        "document_id": document.id
    }