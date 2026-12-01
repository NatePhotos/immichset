# Dropbox downloads for videos

Videos play from your NAS, but a client's **download** button can send them to Dropbox's fast network instead of your home connection. Nothing is shared publicly. Each download asks Dropbox for a link that stops working after four hours, and the Dropbox copy is deleted some days after the gallery expires. The original always stays on your NAS.

## Set up once

1. Go to <https://www.dropbox.com/developers/apps> and choose **Create app**. Pick **Scoped access**, then **App folder**, and give it any name. The app can only see its own folder, never the rest of your Dropbox.
2. On the app's **Permissions** tab turn on `files.content.write` and `files.content.read`, then press **Submit**.
3. On the **Settings** tab, copy the **App key** and **App secret**.
4. On a computer with Node installed, run the helper and follow the two steps it prints. Give the full path to the file, or run the command from the project folder:

   ```bash
   node /full/path/to/immichset/dropbox/token.mjs YOUR_APP_KEY YOUR_APP_SECRET
   ```

5. In the admin panel open **Connections → Dropbox**, paste the key, secret and the refresh token it printed, press **Save**, then **Test Dropbox**.

## How it behaves

- Every ten minutes the server looks for new videos in published galleries and uploads each one to Dropbox, one at a time, in the background. Until a video's copy is ready its download comes from your NAS as before.
- A video taken out of a gallery loses its Dropbox copy. So does a gallery you delete.
- **Delete the Dropbox copy this many days after the gallery expires** (default 14) is set in the same place. A gallery with no expiry date keeps its copies until the gallery or video is removed. Set 0 to delete the day it expires.
- Photos are not affected, and **Download All** still builds its zip from your NAS.

## Uploading a video straight to Dropbox

In a gallery's set, choose **Add media → Upload video to Dropbox**. The file goes from your browser to Dropbox without passing through your NAS or Immich, so it needs the setup above and a signed-in admin.

- **Your NAS has no copy.** Keep your own backup. The nightly database backup records where each file is, not the video itself.
- The files are in the app folder under `_originals`. **The app never deletes or moves them**, including when a gallery expires or you remove the video, its set or its gallery. To free space, delete them in Dropbox yourself.
- If an upload is interrupted, choose the same file again within six days to resume it. Keep the page open while it uploads.
- Give it a YouTube link and it plays among the photos. Without one it is listed under **Video downloads** with no preview. These videos are not included in zip downloads.
- During an upload your browser holds a token that expires within hours and is limited to writing files. Within the app folder that permission also allows changing or deleting files, so it is only given to a signed-in admin page.
- A client's download link works for four hours, for anyone who has it.

### One zip of a set's videos

When a set has two or more finished Dropbox videos, **Make video zip** builds one zip of them. The server reads each video from Dropbox and sends the zip straight back, so every video passes through your connection once in each direction; nothing is written to the NAS disk. Keep the server running until it finishes. A restart or failure leaves a **Try again** button.

The zip is kept in the app folder under `_videozips`. Clients get it by choosing that set under **Download All**, which downloads it from Dropbox when the set has only videos; the list on the page offers each video on its own. If the videos or their names change, the old zip is hidden until you make it again. The app never deletes old zips, so remove them in Dropbox to free space. A zip needs as much extra Dropbox space as the videos themselves.

### One zip of a whole gallery

In a gallery with videos kept in Dropbox, **Make full gallery zip** builds one zip of every set's photos and videos, each set in its own folder, and keeps it in the app folder under `_galleryzips`. Clients then get it as **Both** (two sets) or **Everything** under **Download All**. It needs as much Dropbox space as the whole gallery, and the whole gallery is uploaded through your connection once. Adding, removing or renaming files or sets hides it until you make it again. The app never deletes old zips.
