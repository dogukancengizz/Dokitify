# Connecting an optional YouTube account

Dokitify can optionally use Google OAuth and the YouTube Data API to read videos you have liked and recent uploads from channels you subscribe to. Connecting an account is not required for search, Global Discover, downloads, playback, playlists, local recommendations or profile management.

## Create your Google OAuth client

1. Open <https://console.cloud.google.com/> and create a Google Cloud project or select an existing one.
2. Enable **YouTube Data API v3** for that project.
3. Configure the OAuth consent screen (Google Auth Platform). If the app is in testing mode, add your Google account as a test user.
4. Create an OAuth client ID and select **Desktop app** as the application type.
5. Copy the client ID into **Dokitify > Settings > YouTube account** and select **Connect**.
6. Complete the Google consent flow and return to Dokitify.

Dokitify requests the read-only `youtube.readonly` scope. The OAuth credential is stored using the local operating system's protected storage and is not sent to a Dokitify server. Use **Disconnect** in Settings to remove the local connection.

## Two discovery modes

### Global Discover (no account required)

Global Discover uses public YouTube search results for widely viewed music videos and global hit songs. Dokitify combines the public result sets and sorts them by the view counts YouTube exposes in search metadata. It can surface all-time hits such as videos with billions of views. This is not an official YouTube chart, and results can vary by region and over time.

### Personalized Discover (account required)

- Videos from your YouTube Liked videos list.
- Recent uploads from channels you subscribe to, filtered for likely music content.

**API limitation:** The official YouTube Data API does not provide the personalized Home/Discover recommendation feed shown on YouTube's website or mobile app. Dokitify cannot reproduce that private recommendation stream. Its optional personalized content is derived from liked videos and subscribed-channel uploads instead.

Google API quotas, OAuth verification requirements, test-user restrictions and account permissions apply. Each developer must configure their own Google Cloud OAuth client; do not publish a private client secret or credentials in the source repository.
