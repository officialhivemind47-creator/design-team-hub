# Design Team Hub — Web App

**Live app:** https://officialhivemind47-creator.github.io/design-team-hub-app/

Team ka saara design kaam ek hi jagah. Koi alag server nahi — app seedha team ke private GitHub repo se connect hoti hai. Har banda apne GitHub account se login karta hai, apna kaam upload karta hai, aur poori team ko wo file preview ke saath dikhti hai.

## Sara system ek table mein

| Cheez | Detail |
|---|---|
| App kahan hai | Public page: officialhivemind47-creator.github.io/design-team-hub-app |
| App ka code | Isi repo mein (`design-team-hub-app`, public) — sirf code hai, team ki files nahi |
| Team ka data | Private repo `officialhivemind47-creator/design-team-hub` — login ke baghair koi file nahi dikhti |
| Repo owner | officialhivemind47-creator |
| Login | Har banda apna GitHub token paste karke login karta hai (sirf is repo, Contents read/write) |
| Har member ka section | Abdul Rahman, Abbas, Saqib, Danyal — har ek ka apna section aur folders |
| File ka naam | Har file ka naam usi UI ke naam par hota hai (masalan `femcura-ui-final.html` → **FemCura UI Final**) |
| Upload | File upload karte hi GitHub repo mein save ho jati hai, title khud UI ke naam se banta hai |
| Preview | HTML, image aur PDF files app ke andar hi preview hoti hain |
| Status | Draft → Review → Approved → Delivered |
| Comments | Har file par team comments kar sakti hai |
| Tags / Pin | Files par tags lagte hain, zaroori file pin ho sakti hai |
| Sync | Login ya Sync/Refresh par repo ki har file khud app mein aa jati hai |
| Tool redirect | Figma / Muse / ChatGPT / Antigravity ka link file ke saath lag sakta hai |
| Token expiry | Token 90 din baad expire hota hai, phir naya banana hota hai |

## Team members

| Member | GitHub | Role |
|---|---|---|
| Abdul Rahman | enoxentar12-spec | Design Lead |
| Abbas | jis27290-svg | Designer |
| Saqib | saqiniazi028-creator | Designer |
| Danyal | officialhivemind47-creator | Designer / Repo owner |

## Login kaise karein

1. Upar wala live link kholo.
2. GitHub par apna fine-grained token banao: Settings → Developer settings → Fine-grained tokens → sirf `design-team-hub` repo select karo → Contents: Read and write.
3. Token app mein paste karke **Token se login** dabao.
4. Apna section kholo aur kaam upload karo.

## Note

- Ye repo public hai lekin is mein sirf app ka code hai.
- Team ki asal files private repo mein hain, token ke baghair koi nahi dekh sakta.
- Token kisi ke saath share na karo, chat mein kabhi na bhejo.
