# Narration Generator

Automatically generates exciting sports commentary for video clips using AI.

## What it does

1. Analyzes your video using Gemini AI to understand the content
2. Generates an exciting narration script using GPT
3. Converts the script to speech using OpenAI TTS
4. Combines the original video with the generated narration

## Prerequisites

- Python 3.8+
- FFmpeg installed (`brew install ffmpeg` on macOS)
- Google Gemini API key
- OpenAI API key

## Setup

1. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

2. Create a `.env` file from the example:
   ```bash
   cp .env.example .env
   ```

3. Add your API keys to `.env`:
   ```
   GEMINI_API_KEY=your_gemini_api_key_here
   OPENAI_API_KEY=your_openai_api_key_here
   ```

4. Create an `input` folder and place your MP4 file inside:
   ```bash
   mkdir -p input
   # Copy your video file to input/
   ```

## Usage

```bash
python narration_generator.py
```

## Output

Results are saved to the `output/` folder:
- `description.txt` - AI-generated description of the video
- `script.txt` - Generated narration script
- `narration.mp3` - Text-to-speech audio
- `output_video.mp4` - Final video with narration
