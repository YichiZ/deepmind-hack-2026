import time
import subprocess
import json
from pathlib import Path
from dotenv import load_dotenv
from google import genai
from openai import OpenAI

load_dotenv()

# Initialize clients
gemini_client = genai.Client()
openai_client = OpenAI()


def get_video_duration(video_path):
    """Get the duration of the video in seconds using ffprobe."""
    cmd = [
        "ffprobe",
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "json",
        str(video_path)
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
    try:
        data = json.loads(result.stdout)
        return float(data["format"]["duration"])
    except (KeyError, ValueError, json.JSONDecodeError):
        print(f"Error getting duration for {video_path}")
        return 0.0


# Find MP4 file in input folder
input_folder = Path(__file__).parent / "input"
output_folder = Path(__file__).parent / "output"
output_folder.mkdir(exist_ok=True)

mp4_files = list(input_folder.glob("*.mp4"))

if not mp4_files:
    raise FileNotFoundError("No MP4 files found in input folder")

video_path = mp4_files[0]
print(f"Processing video: {video_path.name}")

# 1. Get Video Duration
duration = get_video_duration(video_path)
print(f"Video Duration: {duration} seconds")

# 2. Describe Video (Gemini)
print("Uploading file to Gemini...")
myfile = gemini_client.files.upload(file=video_path)

while myfile.state.name == "PROCESSING":
    print("Waiting for video to be processed...")
    time.sleep(2)
    myfile = gemini_client.files.get(name=myfile.name)

print("Generating description...")
response = gemini_client.models.generate_content(
    # Updated model name for better performance if possible, or stick to flash
    model="gemini-3-flash-preview",
    contents=[
        myfile, "describe this video in detail."]
)

description = response.text
print("Description generated.")
# Save description for inspection
(output_folder / "description.txt").write_text(description)

# 3. Generate Script (OpenAI)
print("Generating narration script...")
# Calculate word limit (approx 2.5 words per second for fast-paced commentary)
word_limit = max(5, int(duration * 2.5))

prompt = f"""
Narrate this video in an exciting way.
The video is VERY SHORT, only {duration:.2f} seconds long.
The script MUST be less than {word_limit} words to fit within the time.
Do not include any scene directions, just the spoken text.

Description:
{description}
"""

completion = openai_client.chat.completions.create(
    model="gpt-5.1",
    messages=[
        {"role": "system", "content": "You are a professional sports commentator."},
        {"role": "user", "content": prompt}
    ]
)

script = completion.choices[0].message.content
print("Script generated.")
(output_folder / "script.txt").write_text(script)
print(f"Script: {script}")

# 4. Generate Audio (OpenAI TTS)
print("Generating audio...")
speech_file_path = output_folder / "narration.mp3"
with openai_client.audio.speech.with_streaming_response.create(
    model="gpt-4o-mini-tts",
    voice="coral",
    input=script
) as response:
    response.stream_to_file(speech_file_path)

print("Audio generated.")

# 5. Combine Video and Audio (FFmpeg)
output_video_path = output_folder / "output_video.mp4"
print("Combining video and audio...")

# -map 0:v (video from first input)
# -map 1:a (audio from second input)
# -c:v copy (copy video stream without re-encoding)
# -shortest (finish when the shortest stream ends)
subprocess.run([
    "ffmpeg", "-y",
    "-i", str(video_path),
    "-i", str(speech_file_path),
    "-map", "0:v", "-map", "1:a",
    "-c:v", "copy",
    "-c:a", "aac",
    "-shortest",
    str(output_video_path)
], check=True)

print(f"Done! Output saved to {output_video_path}")
