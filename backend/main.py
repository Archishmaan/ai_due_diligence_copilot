import os
import sys
from fastapi import FastAPI, UploadFile, File, BackgroundTasks, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

# Add parent directory to path so we can import backend packages
sys.path.append(os.path.dirname(os.path.dirname(__file__)))

from backend.rag_engine import (
    process_and_add_file,
    delete_file_from_db,
    get_registry,
    get_executive_summary,
    get_risk_assessment,
    get_growth_opportunities,
    ask_interactive_question,
    DATA_DIR
)

app = FastAPI(title="AI Due Diligence Copilot API")

class AnalyzeRequest(BaseModel):
    model: str = "llama3"

class ChatRequest(BaseModel):
    question: str
    model: str = "llama3"

@app.post("/api/upload")
async def upload_file(background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(status_code=400, detail="No filename provided")
        
    # Standardize filename (remove path components if any)
    filename = os.path.basename(file.filename)
    file_path = os.path.join(DATA_DIR, filename)
    
    try:
        # Save file to disk
        with open(file_path, "wb") as buffer:
            content = await file.read()
            buffer.write(content)
            
        # Queue parsing & embedding in background
        background_tasks.add_task(process_and_add_file, file_path, filename)
        return {"filename": filename, "status": "processing"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"File saving failed: {str(e)}")

@app.get("/api/documents")
async def get_documents():
    return get_registry()

@app.delete("/api/documents/{filename}")
async def delete_document(filename: str):
    success = delete_file_from_db(filename)
    if success:
        return {"status": "success", "message": f"Document {filename} deleted"}
    else:
        raise HTTPException(status_code=500, detail="Failed to delete document from database")

@app.post("/api/analyze/summary")
async def analyze_summary(req: AnalyzeRequest):
    try:
        res = get_executive_summary(req.model)
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/analyze/risks")
async def analyze_risks(req: AnalyzeRequest):
    try:
        res = get_risk_assessment(req.model)
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/analyze/growth")
async def analyze_growth(req: AnalyzeRequest):
    try:
        res = get_growth_opportunities(req.model)
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/chat")
async def chat_query(req: ChatRequest):
    if not req.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty")
    try:
        res = ask_interactive_question(req.question, req.model)
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Mount the frontend directory static files at root
FRONTEND_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "frontend")
os.makedirs(FRONTEND_DIR, exist_ok=True)

# Serve the static files
app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
