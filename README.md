# Sound Library

<img src="image.png" alt="Sound Library" />

Quick personal util project to better handle thousands of audio files. Better than native audio players and VLC etc.

Useful for video and game creators that frequently have tens of thousands of SFX and music files for their creations.

Currently intended to work locally but eventually the files could be hosted on the cloud using a bucket such as Cloudflare's R2 or Google Drive.

Works with `.wav`, `.ogg`, and `.mp3`. Dedupes if multiple extensions exist for same audio on sibling dirs and shows what extensions we have for each audio item.

# Setup

- Create a `.env` file using the `.template.env` to set the root dir containing the audio packs.

- Run `bun dev`.

- Access it at http://localhost:5173
