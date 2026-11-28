# Large videos: one upload, lighter playback

## Goal

A video of about 10 GB (two hours at 1080p) is uploaded to a gallery once. Viewers watch
the smaller playback copy that Immich makes. Downloads give them the untouched original.

## 1. Upload limit

- The default for the largest video (`UPLOAD_MAX_VIDEO_MB`) rises from 4096 to 12288. This covers
  the setting's default, the admin page's fallback and the example compose file.
- An install with its own saved or environment value keeps it until the owner changes it.
- Immich keeps both the original and its playback copy, so storage must hold both.

## 2. Upload time

Node limits the time to receive a whole request to 5 minutes by default. A large upload on a
slower connection can take longer.

- `POST /api/admin/upload`, for photos and video, has no total time limit once admin access has
  been checked. It is stopped if no data arrives for 2 minutes.
- Every other request keeps a 5-minute limit on receiving the request. The limit on receiving
  headers does not change.
- A failed upload is started again from the beginning. Uploads cannot be resumed.
- An upload that exceeds the size limit reports the limit. Any other broken upload reports that
  it was interrupted. Today both report the size limit.
- Sending the file on to Immich must also survive a long upload. A test has to show this.

## 3. Playback for large videos

A video is large when its original is more than 2 GB (2048 MB). The threshold is fixed.

- Viewers get only the playback copy (`size=video`). The quality menu is hidden, no connection
  test runs, and a saved "Original" choice is ignored.
- The server refuses `size=video-orig` for a large video.
- If the server cannot find a video's size, it treats the video as large.
- The gallery's video list tells the page which videos are limited to the playback copy.
- Downloads still give the original, through Dropbox when its copy is ready. Download
  permissions and **Download All** do not change.
- Videos of 2 GB or less behave as they do now.

## 4. Copy status in the admin

The admin's preview of a large video shows one of:

- **Viewing copy ready**, with the copy's size.
- **No smaller copy yet**, when the playback stream is the same size as the original.
- **Couldn't check the viewing copy**, when either size cannot be read.

Without a smaller copy, Immich serves the original as the playback stream. The video still plays,
but it is no lighter. Playback is not blocked, because a video that is never converted would then
never play. The app does not change Immich's transcoding settings.

## Out of scope

- Uploading a separate viewing copy.
- Resumable uploads.
- Starting or tracking Immich's transcoding.
- Changes to Dropbox copies. They need enough free Dropbox space for the original.

## Testing

Automated tests cover:

- the upload route outlasting the general time limit, and being stopped when idle;
- the general time limit still applying to other requests;
- the message for an oversized upload and for an interrupted one;
- the 2 GB rule on both sides of the threshold, and an unknown size;
- an original download of a large video;
- each of the three copy statuses.

Tests use short time limits and reported sizes in place of large files. The final check is an
upload of the real 10 GB file on the deployed app: it finishes, Immich makes a smaller copy, the
gallery plays that copy and the download matches the original's size.

## Before deployment

The source branch must be compared with the deployed files, so that a deploy does not overwrite
other work.
