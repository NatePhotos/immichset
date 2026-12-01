# YouTube playback for gallery videos

## Goal

A gallery video can play through YouTube's player, so that quality follows the viewer's
connection and playback does not use the home upload speed.

## Admin

- The video is still added to the gallery. The owner uploads it to YouTube separately, as
  **Unlisted** with embedding allowed.
- The admin's preview of a video has a **YouTube link** box. Saving stores the link; saving it
  empty removes it.
- The link belongs to the video, so it applies in every gallery that holds the video.
- Anything not recognised as a YouTube video link is rejected. Only the video id is stored.
- The app does not check the video's privacy, its embed setting or that it matches.

## Gallery

- A video with a link plays in YouTube's player (`youtube-nocookie.com`) in the lightbox. The
  quality menu is hidden.
- Closing the lightbox or moving to another item stops playback.
- Autoplay is requested; a phone may still need a tap.
- Thumbnails, downloads and sharing are unchanged and use the original under the same rules.
- Videos without a link behave as before.

## Privacy

- The video id is sent only in responses that already require access to the gallery.
- Anyone who has the YouTube link can watch it outside the gallery.
- YouTube may show ads. The privacy-enhanced address does not prevent that.
- If YouTube blocks or removes a video there is no automatic fallback. The owner clears the link.

## Out of scope

- Connecting a YouTube account or uploading automatically.
- Videos on the main website.

## Testing

Automated tests cover link parsing, saving and clearing, admin-only writes, and that the id
reaches only visitors who may see the gallery. The player and the admin box are checked in a
browser.
