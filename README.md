# RAG Chat Backend - Document Q&A System

A backend service where users can upload documents (PDFs or text files) and ask questions about them. The system uses RAG (Retrieval-Augmented Generation) - basically it finds relevant parts of the document and feeds them to an AI to get accurate answers.

## Getting Started

### Install Dependencies
```bash
pip install -r requirements.txt
```

### Setup Environment Variables
Create a `.env` file in the root directory:
```
SECRET_KEY=your-secret-key-here
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60
GEMINI_API_KEY=your-gemini-api-key-here
```

### Run the Server
```bash
uvicorn app.main:app --reload
```

Server starts at `http://localhost:8000`

## How the System Works

### Basic Flow
1. **User registers and logs in** - gets a JWT token for authentication
2. **User uploads a PDF or TXT file** - system:
   - Splits document into chunks (300 tokens each with overlap)
   - Creates embeddings (vector representations) for each chunk
   - Stores embeddings in FAISS index (super fast vector search)
3. **User asks a question** - system:
   - Converts question to embedding
   - Searches FAISS to find 5 most similar chunks
   - Sends these chunks + question to Gemini LLM
   - Returns the answer

### Data Storage
- **Database (SQLite)**: User accounts, document metadata, chunk info
- **FAISS Indexes**: Vector embeddings stored in `data/faiss_indexes/`
- **Uploads Folder**: Original PDF/TXT files in `data/uploads/`

Each document gets its own FAISS index for fast and isolated search.

## Design Decisions & Why

### Why FastAPI?
- It's fast and modern with good documentation
- Built-in data validation with Pydantic (catches bad requests automatically)
- Easy JWT integration
- Auto-generates API documentation

### Why SQLite?
- Single file database = easy to backup and move
- No external database needed for PoC
- Good enough for this project scope
- SQLAlchemy ORM keeps code clean

### Why FAISS for Search?
- Insanely fast vector similarity search
- Runs on CPU (no GPU needed)
- Works well for our chunk sizes
- Facebook's project, battle-tested
- Per-document indexes = clean separation and fast searches

### Why Sentence-Transformers MiniLM?
- Lightweight (33MB) and runs on CPU
- Good quality embeddings for documents
- Fast inference (important for latency)
- Open source and free
- Considered OpenAI embeddings but they're expensive and need API calls

### Why Gemini 2.5 Flash Lite?
- Lower latency = faster responses
- Cheaper than larger models
- Works well with retrieved context 
- Fast enough for real-time Q&A

### Chunk Size (300 tokens with 50 token overlap)?
- Tried 256 and 512 - 300 felt like the sweet spot
- Not too small (loses context), not too big (mixes topics)
- Overlap helps with information at chunk boundaries

### Temperature 0.7 for LLM?
- 0.3 was too conservative (too many "I don't know")
- 1.0 was too creative (made up answers)
- 0.7 = confident but still grounded in context

## API Documentation

### Endpoints (All need JWT in Authorization header except register/login)

**POST /auth/register**
- Create new user account
- Body: `{"email": "user@example.com", "password": "pass123"}`
- Returns: Success message

**POST /auth/login**
- Login to get JWT token
- Body: `{"email": "user@example.com", "password": "pass123"}`
- Returns: `{"access_token": "token_here", "token_type": "bearer"}`

**GET /chat/documents**
- List all your uploaded documents
- Headers: `Authorization: Bearer {token}`
- Returns: Array of documents with ID, filename, created date

**POST /upload**
- Upload a PDF or TXT file
- Headers: `Authorization: Bearer {token}`
- Body: Form data with file
- Returns: Number of chunks created and filename
- Process: Chunks + embeds + creates FAISS index automatically

**POST /chat**
- Ask a question about a document
- Headers: `Authorization: Bearer {token}`
- Body: `{"document_id": 1, "question": "What is...?"}`
- Returns: `{"answer": "...", "question": "...", "chunks_used": 5}`

**DELETE /chat/documents/{id}**
- Delete a document (and all associated files)
- Headers: `Authorization: Bearer {token}`
- Returns: Success message
- Also removes: chunks from DB, FAISS index, uploaded file

## Project Structure

```
assesment/
├── app/
│   ├── main.py                 # FastAPI app setup and static file serving
│   ├── config.py               # Loads settings from .env
│   ├── database.py             # SQLAlchemy engine and session
│   ├── models/
│   │   ├── users.py           # User model
│   │   ├── document.py        # Document model
│   │   └── chunk.py           # Chunk model (stores chunk text)
│   ├── routes/
│   │   ├── auth.py            # Login/Register endpoints
│   │   ├── upload.py          # File upload and processing
│   │   └── chat.py            # RAG search and LLM endpoints
│   ├── schemas/
│   │   └── user.py            # Request validation models
│   ├── services/
│   │   ├── embedding.py       # Loads Sentence-Transformers model
│   │   ├── file_processer.py  # PDF chunking, text extraction
│   │   └── faiss_service.py   # FAISS index creation/search
│   └── utils/
│       ├── auth.py            # Password hashing and JWT creation
│       └── dependencies.py    # get_current_user for auth checks
├── public/
│   ├── index.html
│   ├── styles.css
│   └── script.js
├── data/
│   ├── uploads/               # Uploaded files stored here
│   └── faiss_indexes/         # One .index file per document
├── requirements.txt
├── .env                       # Not in git, create locally
└── README.md
```

## Testing with Postman

Import the included `RAG-Chat-API.postman_collection.json` file into Postman.

Or test manually:
```bash
# 1. Register
curl -X POST http://localhost:8000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"test123"}'

# 2. Login (copy the token)
curl -X POST http://localhost:8000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"test123"}'

# 3. Upload file
curl -X POST http://localhost:8000/upload \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -F "file=@document.pdf"

# 4. Ask question
curl -X POST http://localhost:8000/chat \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"document_id": 1, "question": "What is the main topic?"}'
```

## What I'm Proud Of

- Clean code structure (each concern separated)
- User data isolation (can't see other users' documents)
- RAG pipeline actually works
- Single command to run everything
- Low latency with good accuracy

## Known Limitations & Future Work

**Current Limitations:**
- No chat history (each question is independent)
- Token expiry is 60 minutes (hardcoded, could make configurable)
- FAISS reloads from disk each query (could cache in memory)
- No rate limiting
- Chunk size is fixed (could be dynamic based on document type)

**What I'd Add for Production:**
- Multi-turn conversations with history
- Caching layer (Redis)
- Better error messages
- Logging and monitoring
- Rate limiting per user
- Async processing for large uploads
- Support for images and other file types

## Troubleshooting

**Getting "I don't know" for valid questions?**
- This is Basic Rag pipe line so clear Question is expected
- Make sure the document uploaded successfully
- Check if the question is related to document content
- FAISS might not find similar chunks if question uses different words

**Token expired?**
- Tokens last 60 minutes, login again

**FAISS index not found?**
- File might not have uploaded properly
- Check `data/faiss_indexes/` folder

## About This Project

This was built as an assignment - focus was on getting working RAG functionality quickly with clean code. I chose libraries and models to balance between:
- **Speed**: Getting it working, low latency responses
- **Cost**: Using free/cheap APIs and open-source models
- **Simplicity**: Easy to understand and modify

It's production-ready for a PoC, but would need more polish for real users (error handling, logging, validation, etc.).
