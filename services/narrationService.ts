#!/usr/bin/env python3
"""
Service to describe a video using Gemini and generate a narration using OpenAI.
"""

import time
import subprocess
import json
from pathlib import Path
from typing import Optional
from dotenv import load_dotenv
from google import genai
from openai import OpenAI

load_dotenv()


class VideoNarrationService:
    def __init__(self):
        """Initialize the Gemini and OpenAI clients."""
        try:
            self.gemini_client = genai.Client()
            self.openai_client = OpenAI()
        except Exception as e:
            print(f"Error initializing clients: {e}")
            raise

    def get_video_duration(self, video_path: Path) -> float:
        """Get the duration of the video in seconds using ffprobe."""
        cmd = [
            "ffprobe",
            "-v", "error",
            "-show_entries", "format=duration",
            "-of", "json",
            str(video_path)
        ]
        try:
            result = subprocess.run(
                cmd, capture_output=True, text=True, check=True)
            data = json.loads(result.stdout)
            return float(data["format"]["duration"])
        except (subprocess.CalledProcessError, KeyError, ValueError, json.JSONDecodeError) as e:
            print(f"Error getting duration for {video_path}: {e}")
            return 0.0

    def describe_video(self, video_path: Path) -> str:
        """Upload video to Gemini and generate a description."""
        print(f"Uploading file to Gemini: {video_path.name}")
        myfile = self.gemini_client.files.upload(file=video_path)

        while myfile.state.name == "PROCESSING":
            print("Waiting for video to be processed...")
            time.sleep(2)
            myfile = self.gemini_client.files.get(name=myfile.name)

        print("Generating description...")
        response = self.gemini_client.models.generate_content(
            model="gemini-1.5-flash",
            contents=[myfile, "describe this video in detail."]
        )
        return response.text

    def generate_script(self, description: str, duration: float) -> str:
        """Generate a narration script using OpenAI based on duration."""
        print("Generating narration script...")
        # Calculate word limit (approx 2.5 words per second for fast-paced commentary)
        word_limit = max(5, int(duration * 2.5))

        prompt = f"""
Narrate this video in an exciting way.
The video is VERY SHORT, only {duration:.2f} seconds long.
The script MUST be less than {word_limit} words to fit within the time.
Make sure to mention passing and scoring in your commentary.
Focus on the action and mention specific player names less frequently.
Do not include any scene directions, just the spoken text.

Description:
{description}
"""
        completion = self.openai_client.chat.completions.create(
            model="gpt-4o",
            messages=[
                {"role": "system", "content": "You are a professional sports commentator."},
                {"role": "user", "content": prompt}
            ]
        )
        return completion.choices[0].message.content

    def generate_audio(self, script: str, output_path: Path):
        """Generate audio from script using OpenAI TTS."""
        print("Generating audio...")
        with self.openai_client.audio.speech.with_streaming_response.create(
            model="tts-1",
            voice="onyx",
            input=script
        ) as response:
            response.stream_to_file(output_path)
        print(f"Audio generated at {output_path}")

    def combine_video_audio(self, video_path: Path, audio_path: Path, output_path: Path):
        """Combine video and audio using FFmpeg."""
        print("Combining video and audio...")
        # -map 0:v (video from first input)
        # -map 1:a (audio from second input)
        # -c:v copy (copy video stream without re-encoding)
        # -shortest (finish when the shortest stream ends)
        cmd = [
            "ffmpeg", "-y",
            "-i", str(video_path),
            "-i", str(audio_path),
            "-map", "0:v", "-map", "1:a",
            "-c:v", "copy",
            "-c:a", "aac",
            "-shortest",
            str(output_path)
        ]
        subprocess.run(cmd, check=True)
        print(f"Done! Output saved to {output_path}")

    def process_video(self, input_video: Path, output_dir: Path):
        """Orchestrate the full video narration process."""
        output_dir.mkdir(exist_ok=True, parents=True)

        print(f"Processing video: {input_video.name}")

        # 1. Get Duration
        duration = self.get_video_duration(input_video)
        print(f"Video Duration: {duration} seconds")

        # 2. Describe
        description = self.describe_video(input_video)
        (output_dir / "description.txt").write_text(description)
        print("Description generated and saved.")

        # 3. Generate Script
        script = self.generate_script(description, duration)
        (output_dir / "script.txt").write_text(script)
        print(f"Script generated and saved: {script}")

        # 4. Generate Audio
        audio_path = output_dir / "narration.mp3"
        self.generate_audio(script, audio_path)

        # 5. Combine
        output_video_path = output_dir / "output_video.mp4"
        self.combine_video_audio(input_video, audio_path, output_video_path)


if __name__ == "__main__":
    # Setup paths
    base_dir = Path(__file__).parent
    input_folder = base_dir / "input"
    output_folder = base_dir / "output"

    mp4_files = list(input_folder.glob("*.mp4"))
    if not mp4_files:
        raise FileNotFoundError("No MP4 files found in input folder")

    video_file = mp4_files[0]

    # Run Service
    service = VideoNarrationService()
    service.process_video(video_file, output_folder)
