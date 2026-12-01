# Set downloads, download-only videos, and uploads straight to Dropbox

## Stage 1: downloads

### Download chooser
- The gallery's main download button (**Download all**) asks what to download when the gallery has
  two or more sets: each set by name, then **Both** (two sets) or **Everything** (three or more).
  The combined choice is one zip. With one set the download starts at once.
- The button on a single photo or video is unchanged. Shared-favourites and favourites-only views keep
  their current behaviour. Download permission rules do not change.

### How clients see a video
- In the admin each video has **How clients see it**: **Play and download** (default) or
  **Download only**. It belongs to the video, so it applies in every gallery holding it.
- Play and download: in the photo grid, played through YouTube if linked, else the current player.
- Download only: not in the photo grid or lightbox. Listed under **Video downloads** below the grid,
  with no preview: a name, length and size when known, and a **Download** button.
- The owner types the name clients see. Blank shows "Video 1", "Video 2"... File names stay private.
- Each set shows its own list, and its zip includes these videos.
- With gallery downloads off, the list is hidden. A download-only video cannot be played from the
  gallery (the server refuses playback), though the downloaded file can be played.

## Stage 2: upload straight to Dropbox

- A set's **Add media** gains **Upload video to Dropbox**. The browser sends the file to Dropbox in
  pieces (upload session). It does not pass through the NAS or Immich. The current upload stays.
- The owner can give the client-visible name and, optionally, a YouTube link.
- An interrupted upload resumes when the same file is chosen again, within Dropbox's 7 days.
- Clients see the video only after the upload has finished.
- With a YouTube link: in the photo grid with YouTube's thumbnail and player, plus original download.
  With downloads off it still plays. Without a link: in **Video downloads**, hidden if downloads are off.
- No favourite hearts on these videos in this version.
- Password, email sign-up, draft and expiry rules apply. A download is a redirect to a Dropbox
  temporary link (valid up to 4 hours for anyone who has it), and is logged like other downloads.
- These videos are **not** in set or combined zips. The chooser says so and says where to get them.
- If Dropbox is unavailable they cannot be downloaded; the NAS has no copy.

### Safety
- These files have their own Dropbox folder and their own table, separate from `dropbox_files`.
- The app never deletes them: not on expiry, not when a video, set or gallery is removed.
  The existing sweep must not be able to touch them.
- The long-lived Dropbox credential stays on the server. The signed-in admin's browser receives a
  short-lived token narrowed to `files.content.write`. That permission also allows changing or
  deleting files in the app folder, so it goes only to the admin session, over a same-origin request,
  and is never stored.
- The server confirms the finished file with Dropbox before showing it to clients.

### Verification gate
Dropbox's CORS pre-flight allows web-page uploads (checked 2026-11-28). A real small-file upload from
the admin must succeed before the work is called done. If it fails, stop and report.

## Out of scope
Deleting originals from Dropbox, including Dropbox files in zips, previews or thumbnails without
YouTube, importing files already in Dropbox, main-website videos.
