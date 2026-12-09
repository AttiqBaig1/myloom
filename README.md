# ● MyLoom — apna free screen recorder

Loom / Awesome Screenshot jaisa Chrome extension, lekin bilkul free aur koi time limit nahi.

- Poori screen, koi window ya koi tab record karein
- Camera bubble jo har Chrome tab par ek hi jagah fixed rehta hai (drag karke jagah badlein, yaad rehti hai); option se Chrome ke bahar bhi
- Microphone + tab/system audio, dono mix
- Pause / Resume, 3-second countdown, shortcut **Alt+Shift+R**
- MP4 ya WebM, 720p / 1080p / 1440p
- **Share link recording shuru hote hi** ban kar copy ho jata hai; Stop dabate hi video **khud GitHub par upload** ho jati hai
- Client link pehle khol le to page intezar karta hai aur video aate hi khud chal jati hai
- "My videos" mein saari uploaded videos, copy link aur delete

Videos is repo ki **`videos` release** mein file ki tarah save hoti hain (har file 2 GB tak), aur
`https://<username>.github.io/<repo>/watch.html?v=...` wala page unhein chalata hai.

## Setup (ek dafa)

1. **GitHub Pages on karein:** repo → Settings → Pages → *Build and deployment* → Source: **Deploy from a branch** → Branch: `main`, folder: **`/docs`** → Save.
2. **Extension install karein:** `extension` folder download karein (ya site se zip) → Chrome mein `chrome://extensions` → **Developer mode** on → **Load unpacked** → `extension` folder chunein. Puzzle icon se MyLoom pin kar lein.
3. **Token banayein** (sirf upload ke liye): GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token →
   Repository access: *Only select repositories* → ye repo → Permissions → **Contents: Read and write** → Generate.
4. MyLoom kholein → **Settings** → repo (`owner/repo`) aur token paste → **Test connection**.

## Istemal

Icon dabayein (ya Alt+Shift+R) → options chunein → **Start recording** → Chrome ke picker mein screen/window/tab chunein
(tab audio chahiye to "Share audio" tick karein) → **Stop** → Download, ya **Upload to GitHub & copy link**.

## Zaroori baatein

- **Public repo = public videos.** Link jis ke paas hoga woh dekh sakta hai, aur repo ke *Releases* page par bhi list nazar aati hai. Private videos ke liye sirf Download use karein (private repo mein share link doosron ke liye nahi chalega).
- Recording ke dauran MyLoom wala tab band na karein (minimize/doosre tab par jana theek hai).
- Camera bubble picture-in-picture window hai; screen record karte waqt woh khud video mein aa jata hai. Tab record karne par bubble nahi aata (sirf us tab ka content record hota hai).
- GitHub ki had: har file 2 GB tak. Repo/Releases ka koi sakht total limit nahi, lekin GitHub ka fair-use lagoo hai — bohot zyada heavy istemal par woh rok sakte hain.
