# -*- coding: utf-8 -*-
# Connexion au compte Telegram de l'utilisateur (gratuit : api_id / api_hash de my.telegram.org + Telethon).
# Le launcher (lib/telegram/worker.js) garde ce processus ouvert et lui parle en JSON, une ligne par message :
#   entree : {"id": 1, "cmd": "search", ...}      sortie : {"id": 1, "ok": true, ...}
#   progression d'un telechargement : {"event": "progress", "job": "...", "done": 123, "total": 456}
# Rien n'est envoye ailleurs que chez Telegram. La session reste dans le dossier de donnees du launcher.
import sys, json, asyncio, os, re, threading, traceback

try:
    from telethon import TelegramClient, errors, utils
    from telethon.tl.types import MessageEntityTextUrl, MessageEntityUrl, DocumentAttributeFilename
except Exception as e:  # module absent : le launcher propose de l'installer
    print(json.dumps({"ready": False, "error": "telethon", "detail": str(e)}), flush=True)
    sys.exit(3)

try:  # chiffrement en C : telechargements bien plus rapides (sinon Telethon chiffre en Python pur)
    import cryptg  # noqa: F401
    FAST = True
except Exception:
    FAST = False

URL_RE = re.compile(r'https?://[^\s<>"\')\]]+', re.I)
client = None
code_hash = None
phone_used = None


def out(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def channel_ref(ent):
    u = getattr(ent, "username", None)
    return ("@" + u) if u else ("id:" + str(utils.get_peer_id(ent)))


async def entity(ref):
    ref = str(ref or "").strip()
    if ref.startswith("id:"):
        pid = int(ref[3:])
        try:
            return await client.get_entity(pid)
        except (ValueError, TypeError):
            await client.get_dialogs()  # remplit le cache des canaux prives
            return await client.get_entity(pid)
    ref = re.sub(r"^https?://t\.me/(s/)?", "", ref).strip("/@ ")
    return await client.get_entity(ref)


def msg_links(m):
    links = []
    for ent, txt in (m.get_entities_text() if m.entities else []):
        if isinstance(ent, MessageEntityTextUrl):
            links.append(ent.url)
        elif isinstance(ent, MessageEntityUrl):
            links.append(txt)
    for u in URL_RE.findall(m.message or ""):
        links.append(u)
    seen, res = set(), []
    for u in links:
        u = u.rstrip(".,;")
        if u not in seen and u.lower().startswith(("http://", "https://")):
            seen.add(u)
            res.append(u)
    return res[:12]


def msg_file(m):
    if not m.document:
        return None
    name = None
    for a in m.document.attributes or []:
        if isinstance(a, DocumentAttributeFilename):
            name = a.file_name
    return {"name": name or ("fichier_" + str(m.id)), "size": m.document.size or 0, "mime": m.document.mime_type or ""}


def msg_row(m, ref, title):
    return {"channel": ref, "channelTitle": title, "id": m.id, "date": m.date.isoformat() if m.date else None,
            "text": (m.message or "")[:1500], "views": m.views or 0, "file": msg_file(m), "links": msg_links(m),
            "url": ("https://t.me/" + ref[1:] + "/" + str(m.id)) if ref.startswith("@") else None}


async def do_search(c):
    q = str(c.get("q") or "").strip()
    limit = max(5, min(100, int(c.get("limit") or 40)))
    rows, errs = [], []
    for ref in c.get("channels") or []:
        try:
            ent = await entity(ref)
            title = getattr(ent, "title", None) or getattr(ent, "first_name", None) or str(ref)
            r = channel_ref(ent)
            found = 0
            async for m in client.iter_messages(ent, search=q or None, limit=limit):
                if m.document or m.message:
                    rows.append(msg_row(m, r, title)); found += 1
            # recherche Telegram stricte : si rien, on retente avec le mot le plus long (le launcher trie ensuite)
            words = sorted([w for w in re.split(r"\s+", q) if len(w) > 2], key=len, reverse=True)
            if not found and words and words[0] != q:
                async for m in client.iter_messages(ent, search=words[0], limit=limit):
                    if m.document or m.message:
                        rows.append(msg_row(m, r, title))
        except Exception as e:
            errs.append({"channel": ref, "error": type(e).__name__ + ": " + str(e)[:200]})
    return {"rows": rows, "errors": errs}


async def do_download(c):
    ent = await entity(c["channel"])
    m = await client.get_messages(ent, ids=int(c["msg"]))
    if not m or not m.document:
        raise Exception("Message ou fichier introuvable")
    job = c.get("job")
    last = [0]

    def prog(done, total):
        if done - last[0] > 512 * 1024 or done == total:
            last[0] = done
            out({"event": "progress", "job": job, "done": done, "total": total})
    # gros blocs (512 Ko, le maximum) : moins d'allers-retours avec les serveurs de Telegram
    path = await client.download_file(m.document, file=c["out"], part_size_kb=512, file_size=m.document.size, progress_callback=prog)
    path = c["out"] if not isinstance(path, str) else path
    return {"path": path, "size": os.path.getsize(path) if path and os.path.exists(path) else 0, "fast": FAST}


async def handle(c):
    global client, code_hash, phone_used
    cmd = c.get("cmd")
    if cmd == "init":
        if client is None:
            client = TelegramClient(c["session"], int(c["api_id"]), c["api_hash"], device_model="AC Paddock", app_version="1")
        if not client.is_connected():
            await client.connect()
        ok = await client.is_user_authorized()
        me = await client.get_me() if ok else None
        return {"authorized": ok, "me": (me.first_name or me.username or "") if me else None, "fast": FAST}
    if client is None:
        raise Exception("Pas encore connecte")
    if cmd == "send_code":
        phone_used = str(c["phone"]).replace(" ", "")
        r = await client.send_code_request(phone_used)
        code_hash = r.phone_code_hash
        return {"sent": True}
    if cmd == "sign_in":
        try:
            if c.get("password"):
                await client.sign_in(password=c["password"])
            else:
                await client.sign_in(phone=phone_used, code=str(c["code"]).strip(), phone_code_hash=code_hash)
        except errors.SessionPasswordNeededError:
            return {"authorized": False, "need_password": True}
        me = await client.get_me()
        return {"authorized": True, "me": me.first_name or me.username or ""}
    if cmd == "dialogs":
        res = []
        async for d in client.iter_dialogs(limit=300):
            if d.is_channel or d.is_group:
                res.append({"ref": channel_ref(d.entity), "title": d.name, "broadcast": bool(d.is_channel and not d.is_group)})
        return {"channels": res}
    if cmd == "search":
        return await do_search(c)
    if cmd == "download":
        return await do_download(c)
    if cmd == "logout":
        await client.log_out()
        return {"authorized": False}
    raise Exception("Commande inconnue : " + str(cmd))


def main():
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    q = asyncio.Queue()

    def reader():
        for line in sys.stdin:
            line = line.strip()
            if line:
                loop.call_soon_threadsafe(q.put_nowait, line)
        loop.call_soon_threadsafe(q.put_nowait, None)
    threading.Thread(target=reader, daemon=True).start()

    async def run_one(line):
        try:
            c = json.loads(line)
        except Exception:
            return
        try:
            r = await handle(c)
            r = dict(r or {}); r["id"] = c.get("id"); r["ok"] = True
            out(r)
        except Exception as e:
            name = type(e).__name__
            msg = str(e)
            if isinstance(e, errors.FloodWaitError):
                msg = "Telegram demande d'attendre " + str(e.seconds) + " s"
            elif isinstance(e, errors.PhoneCodeInvalidError):
                msg = "Code faux"
            elif isinstance(e, errors.PhoneCodeExpiredError):
                msg = "Code expire, redemande un code"
            elif isinstance(e, errors.PasswordHashInvalidError):
                msg = "Mot de passe faux"
            elif isinstance(e, errors.ApiIdInvalidError):
                msg = "api_id ou api_hash faux"
            out({"id": c.get("id"), "ok": False, "error": msg, "type": name})

    async def loop_main():
        out({"ready": True})
        while True:
            line = await q.get()
            if line is None:
                break
            asyncio.ensure_future(run_one(line))
        if client is not None:
            await client.disconnect()
    loop.run_until_complete(loop_main())


if __name__ == "__main__":
    main()
