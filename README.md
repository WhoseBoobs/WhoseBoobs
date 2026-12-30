# Unveiled

Guess the actress from movies and TV. Two photos a day with the face blacked out, two guesses each.

## Put it online (once, about 10 minutes)

This uses GitHub Pages, which is free for public repositories.

1. Make a free account at https://github.com.
2. Create a **New repository**, name it `unveiled`, choose **Public**.
3. On the new repository page, click **uploading an existing file**, drag in everything inside
   this folder, and click **Commit changes**.
4. Go to **Settings > Pages**. Under **Branch** pick `main` and `/ (root)`, then **Save**.
5. After a few minutes your game is at `https://YOUR-USERNAME.github.io/unveiled/`.
   Send that link to anyone.

## Turn on the Publish button (once)

1. On GitHub: your picture > **Settings > Developer settings > Personal access tokens >
   Fine-grained tokens > Generate new token**.
2. **Repository access:** Only select repositories > `unveiled`.
3. **Permissions:** add **Contents**, set to **Read and write**. Nothing else.
4. Choose an expiry date, generate, and copy the token.
5. Open your editor at `https://YOUR-USERNAME.github.io/unveiled/editor.html`, open
   **Publishing setup**, and paste it in with your username and repository name.

The token is like a password. Only type it into your own editor, on your own device, and don't
share it. If it leaks or you lose a device, delete the token on GitHub.

## Name suggestions (once, then every few months)

In the editor, open **Actress name list** and click **Get the latest names**. With Publishing
setup filled in, it publishes `names.js` for you; otherwise it saves the file for you to add to
the game folder. Players then see suggestions as they type, and small spelling slips still count.

Names come from [Wikidata](https://www.wikidata.org), which is free to reuse.

## Every day

1. Open your editor page (a phone works too).
2. Check the date. It starts on the next date with nothing published.
3. Add two photos, drag the black circle over each face, type each actress's name.
4. Click **Test**, then go back and click **Publish**.

Publish the evening before, so early players and other time zones have photos at their midnight.

Without the Publish button: click **Save as file**, then upload that file into the `days` folder
on GitHub (**Add file > Upload files**).

## Good to know

- Use photos you have permission to publish. Movie stills and press photos usually belong to
  studios or photographers, who can have them taken down. Wikimedia Commons has freely licensed
  photos of many actors (credit as each one asks).
- The repository is public, so someone technical can see photos published ahead of time.
- Each player's record is stored on their own phone.

## Which file does what

| File | What it is |
|---|---|
| `days/` | one file per day, made by the editor |
| `content.js` | title, topic, timer and colour |
| `editor.html`, `editor.js` | your daily editor |
| `index.html`, `game.js` | the game |
| `shared.js` | photos per day, guesses per photo, answer matching |
| `style.css` | the look |
