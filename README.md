# Pixora — AI Text-to-Image Generation Application

**Team Name:** Vision Forge  
**Project Title:** Pixora

Pixora is an AI-powered text-to-image studio built with **React.js**, **Tailwind CSS**, **Python**, and **FastAPI**. Users can enter text prompts, select from 6 artistic styles (`Realistic`, `Anime`, `3D Art`, `Digital Painting`, `Fantasy`, `Cartoon`) and 3 aspect ratios (`Square`, `Portrait`, `Landscape`), enhance prompts, preview results, download PNG or JPEG files, and manage a private **My Creations** library.

## Features

- **Home Showcase:** Instant prompt bar, style pills, and curated sample artwork.
- **Image Generation Studio:** Style presets, dimensions, prompt enhancer, multi-image generation, loading states, and PNG/JPEG export.
- **Authentication & Privacy:** Secure registration/login (`PBKDF2-SHA256` + JWT), private user image history, favourites, and deletion.
- **Zero-Config Ready + Hosted AI Support:** Runs immediately out-of-the-box with the built-in **Local Creative Synthesizer**, and seamlessly upgrades to **Hugging Face (FLUX / Stable Diffusion)**, **Stability AI**, or **OpenAI Images** when backend API keys are set in `.env`.

## Quick Start

```bash
pip install -r requirements.txt
python run.py
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000) in your browser.

## Optional Hosted AI Configuration

Copy `.env.example` to `.env` and add your backend API key (never exposed to the frontend):

```env
AI_PROVIDER=auto
HF_API_TOKEN=your_huggingface_token_here
HF_MODEL_ID=black-forest-labs/FLUX.1-schnell
```

## Running Tests

```bash
pytest -v
```
