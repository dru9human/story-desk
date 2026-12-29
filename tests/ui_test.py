"""소설 책상 화면 시험 (가짜 AI로. 진짜 키도 돈도 안 쓴다)
   python3 tests/ui_test.py [그림 저장 폴더] [--start --edit --fuzz --picture --cast --write --auto --trouble --memory --phone 중에 골라서]
   가짜 AI(tests/mock-ai.mjs)와 사이트(wrangler dev)를 빈 저장소로 알아서 켜고 끈다."""
import json, re, subprocess, sys, tempfile, time, urllib.parse, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

SITE, MOCK, PASS = "http://127.0.0.1:8791/", "http://127.0.0.1:9911", "시험 암호 문장"
ROOT = Path(__file__).resolve().parent.parent
SHOTS = next((Path(a) for a in sys.argv[1:] if not a.startswith("--")), None)
FAKE = {"PASSPHRASE": PASS, "DEEPSEEK_KEY": "ds-test-0000", "NOVELAI_KEY": "pst-not-a-real-token-0000", "XAI_KEY": "xai-test-0000",
        "DEEPSEEK_BASE": MOCK + "/ds", "NOVELAI_BASE": MOCK + "/nai", "XAI_BASE": MOCK + "/xai", "NOVELAI_IMAGE_BASE": MOCK + "/img"}
web = urllib.request.build_opener(urllib.request.ProxyHandler({}))
mock = lambda q="": json.load(web.open(MOCK + ("/set?" + q if q else "/log")))
chats = lambda who: [e for e in mock() if e["kind"] == who + "/chat/completions"]
done = [0]


def ok(what, cond, more=""):
    if not cond:
        raise AssertionError("✗ " + what + ("  → " + str(more) if more != "" else ""))
    done[0] += 1
    print("✓", what)


class Desk:
    def __init__(self, br, phone=False, **kw):
        self.cx = br.new_context(viewport={"width": 390, "height": 844} if phone else {"width": 1280, "height": 860}, has_touch=phone, is_mobile=phone, locale="ko-KR", **kw)
        self.p = self.cx.new_page()
        self.errors = []
        self.p.on("pageerror", lambda e: self.errors.append(str(e)))

    def enter(self):
        p = self.p
        p.goto(SITE)
        p.fill("#lockPass", PASS)
        p.check("#lockRemember")
        p.click("#lockGo")
        p.wait_for_selector("#app:not([hidden])")
        self.wait("window.__sd.S")
        return self

    def wait(self, js, arg=None, ms=20000, what=""):
        """사이트가 eval을 막아 둬서(CSP) 밖에서 되풀이해 물어본다"""
        end = time.time() + ms / 1000
        while time.time() < end:
            if self.p.evaluate(js if "=>" in js.split("(")[0] or js.lstrip().startswith("(") or re.match(r"^\w+ =>", js) else "() => (" + js + ")", arg):
                return
            self.p.wait_for_timeout(25)
        raise AssertionError("기다리다 끝남: " + (what or js))

    def s(self, js="S => S"):
        return self.p.evaluate("(%s)(window.__sd.S)" % js)

    def idle(self, ms=20000):
        self.wait("!window.__sd.busy && !window.__sd.live", ms=ms)

    def shot(self, name):
        if SHOTS:
            SHOTS.mkdir(parents=True, exist_ok=True)
            self.p.screenshot(path=str(SHOTS / (name + ".png")))

    def new(self, setting="비 오는 항구 도시의 택배 회사.", chars="서진: 28세. 마루: 41세.", start=""):
        p = self.p
        p.click("#bNew")
        p.wait_for_selector("#start:not([hidden])")
        p.fill("#sSetting", setting); p.fill("#castText", chars); p.fill("#sStart", start)

    def say(self, t=""):
        self.p.fill("#input", t)
        self.p.press("#input", "Enter")
        self.wait("window.__sd.busy")
        self.idle()

    def caret(self, text, at_end=True):
        """본문에서 text가 있는 자리를 눌러 글자 사이에 커서를 놓는다"""
        box = self.p.evaluate("""([t, end]) => {
          const w = document.createTreeWalker(document.querySelector('#storyView'), 4); let n;
          while ((n = w.nextNode())) { const i = n.data.indexOf(t); if (i >= 0) { n.parentElement.scrollIntoView({block:'center'}); const r = document.createRange(); r.setStart(n, end ? i + t.length : i); r.collapse(true);
            const c = r.getClientRects()[0] || n.parentElement.getBoundingClientRect(); return [c.left, c.top + c.height / 2]; } } return null; }""", [text, at_end])
        assert box, "본문에 없는 글: " + text
        self.p.mouse.click(box[0], box[1])
        return self


def run_start(br):
    """세 칸 시작 화면 → ✨ → 시작 → 이어 쓰기"""
    mock("slow=12")
    d = Desk(br).enter(); p = d.p
    p.click("#bNew")
    ok("새 이야기에는 세 칸만 보인다", p.is_visible("#sSetting") and p.is_visible("#castText") and p.is_visible("#sStart") and not p.is_visible("#composer") and not p.is_visible("#side"))
    ok("새 이야기는 딥시크로 시작", d.s("S => S.ai.provider") == "deepseek")
    d.shot("1-start-pc")
    p.click("#bStart")
    ok("빈칸으로 시작하면 알려 준다", "한 줄만" in p.inner_text("#toasts") and not mock())
    p.fill("#sIdea", "유령에게 온 택배만 배달하는 회사")
    p.press("#sIdea", "Enter")
    d.wait("document.querySelector('#sSetting').value.length > 10")
    ok("✨ 채우기는 쓰는 대로 칸에 보인다", p.evaluate("window.__sd.busy") and p.input_value("#sStart") == "", p.input_value("#sStart"))
    d.idle()
    ok("세 칸이 다 찼다", "항구 도시" in p.input_value("#sSetting") and "잊힌다" in p.input_value("#sSetting") and "마루: 41세" in d.s("S => S.chars") and p.input_value("#sStart").startswith("마지막 상자"))
    ok("등장인물은 인물마다 카드로 나뉜다", [c.input_value() for c in p.locator(".ccard .cname").all()] == ["서진", "마루"] and p.input_value(".ccard:nth-child(2) .cdesc").startswith("41세") and not p.is_visible("#castText"))
    ok("다른 칸 글이 섞이지 않는다", "[" not in p.input_value("#sSetting") + d.s("S => S.chars") + p.input_value("#sStart"))
    ok("제목도 붙는다", d.s("S => S.title") == "유령 택배", d.s("S => S.title"))
    ok("✨는 딥시크가 쓴다", len(chats("ds")) == 1 and not chats("xai") and "유령에게 온" in chats("ds")[0]["body"]["messages"][1]["content"])
    d.shot("2-filled-pc")
    # 직접 고친 칸은 다시 눌러도 그대로
    p.click("#bCastText"); p.fill("#castText", "내가 적은 사람: 30세.")
    mock("ds=402&xai=noeffort")
    p.click("#bFill"); d.wait("window.__sd.busy"); d.idle()
    ok("딥시크가 안 되면 그록이 대신 채운다", len(chats("ds")) == 1 and len(chats("xai")) == 2)
    ok("그록이 생각 길이 설정을 못 받으면 빼고 다시 부탁한다", ["reasoning_effort" in c["body"] for c in chats("xai")] == [True, False])
    ok("직접 적은 칸은 ✨가 안 바꾼다", d.s("S => S.chars") == "내가 적은 사람: 30세." and "이미 정해 둔 것" in chats("xai")[-1]["body"]["messages"][1]["content"])
    mock("ds=ok&xai=ok")
    p.click("#bStart")
    d.wait("document.querySelector('#newPart') && document.querySelector('#newPart').innerText.length > 12")
    mid = p.inner_text("#newPart")
    ok("글이 쓰는 대로 보인다", p.evaluate("window.__sd.busy") and "딥시크" in mid)
    ok("첫 시작 글이 앞에 있다", p.inner_text("#storyView").startswith("마지막 상자에는"))
    d.shot("3-live-pc")
    d.idle()
    b = chats("ds")[0]["body"]
    ok("딥시크에 제대로 부탁한다", b["model"] == "deepseek-flash" and b["stream"] is True and b["thinking"] == {"type": "disabled"} and abs(b["temperature"] - 0.75) < 1e-6, b["temperature"])
    u = b["messages"][1]["content"]
    ok("배경·등장인물·첫 시작이 들어간다", "[소설 배경]\n비 오는 항구" in u and "내가 적은 사람" in u and "[지금까지 내용]\n마지막 상자" in u and "바로 이어서" in u)
    ok("옆 칸이 나오고 세 칸은 사라진다", p.is_visible("#side") and p.is_visible("#fSetting") and not p.is_visible("#start") and p.is_visible("#composer"))
    ok("나머지 설정은 더 보기로 접혀 있다", p.is_visible("#dMore > summary") and not p.is_visible("#fTitle") and not p.is_visible("#fProv"))
    n = len(d.s("S => S.story"))
    d.say("상자를 연다")
    st = d.s("S => S.story")
    ok("내 행동 뒤에 이어 쓴다", "\n\n▶ 상자를 연다\n\n딥시크 " in st and len(st) > n)
    ok("AI가 앞 내용을 다 본다", "▶ 상자를 연다" in chats("ds")[-1]["body"]["messages"][1]["content"] and "마지막 상자에는" in chats("ds")[-1]["body"]["messages"][1]["content"])
    d.shot("4-story-pc")
    p.click("#bUndo"); p.click("#bUndo")
    ok("처음까지 되돌리면 세 칸이 다시 나온다", p.is_visible("#start") and p.input_value("#sStart").startswith("마지막 상자") and d.s("S => S.story") == "")
    ok("오류 없음", not d.errors, d.errors)
    d.cx.close()


def run_edit(br):
    """본문을 눌러 바로 고치기"""
    mock("slow=1")
    d = Desk(br).enter(); p = d.p
    d.new(); p.click("#bStart"); d.wait("window.__sd.busy"); d.idle()
    d.say("왼쪽으로 간다")
    d.say("문을 두드린다")
    before = d.s()
    ok("본문은 눌러서 고칠 수 있게 열려 있다", p.evaluate("document.querySelector('#storyView').isContentEditable"))
    d.caret("번째 장면이다.")
    p.keyboard.type(" 고양이가 울었다.")
    ok("고치는 동안 표시가 뜬다", p.is_visible("#bEdit"))
    d.shot("5-edit-pc")
    p.click("#bEdit")
    s = d.s()
    ok("고친 글이 그 자리에 들어간다", "장면이다. 고양이가 울었다. 비가" in s["story"], s["story"][:120])
    ok("고쳐도 차례가 그대로 남는다", len(s["turns"]) == 3 and s["turns"][1]["before"] == before["turns"][1]["before"] + len(" 고양이가 울었다."), [t["before"] for t in s["turns"]])
    ok("다른 글은 안 바뀐다", s["story"].replace(" 고양이가 울었다.", "", 1) == before["story"])
    # 다시 쓰기: 마지막 AI 글만 바뀐다
    head = s["story"][: s["turns"][2]["aiStart"]]
    p.click("#bRetry"); d.wait("window.__sd.busy"); d.idle()
    s = d.s()
    ok("고친 뒤에도 다시 쓰기는 마지막 글만 바꾼다", s["story"].startswith(head) and s["story"].count("▶") == 2)
    # 줄 나누기 · 문단 더하기
    d.caret("늦었어. 뛰어.")
    p.keyboard.press("End")
    p.keyboard.press("Enter"); p.keyboard.press("Enter")
    p.keyboard.type("새로 넣은 문단.")
    p.click("#bEdit")
    s = d.s()
    ok("엔터 두 번으로 문단을 넣는다", '뛰어."\n\n새로 넣은 문단.\n\n마루가' in s["story"], repr(s["story"][:400]))
    ok("화면에도 문단으로 보인다", p.evaluate("[...document.querySelectorAll('#storyView p')].some(x => x.innerText.trim() === '새로 넣은 문단.')"))
    # 마지막 AI 글을 통째로 골라 지우기
    last = s["turns"][-1]
    p.evaluate("""() => { const ps = [...document.querySelectorAll('#storyView p')]; let i = ps.map(x => x.className).lastIndexOf('me');
      document.querySelector('#storyView').focus(); const r = document.createRange(); r.setStart(ps[i + 1].firstChild, 0); r.setEndAfter(ps[ps.length - 1].lastChild); const g = getSelection(); g.removeAllRanges(); g.addRange(r); }""")
    p.keyboard.press("Delete")
    p.click("#bEdit")
    s = d.s()
    ok("골라서 지운 글이 빠진다", s["story"].endswith("▶ 문을 두드린다"), repr(s["story"][-60:]))
    ok("그 차례는 남아 있다", len(s["turns"]) == 3 and s["turns"][-1]["aiStart"] == len(s["story"]), s["turns"][-1])
    d.say("")
    s = d.s()
    ok("지운 자리부터 이어 쓴다", "▶ 문을 두드린다\n\n딥시크 " in s["story"])
    p.click("#bUndo"); p.click("#bUndo")
    s = d.s()
    ok("되돌리기가 이어진다", s["story"].count("▶") == 1 and p.input_value("#input") == "문을 두드린다")
    # 서버에 저장됐는지
    d.wait("document.querySelector('#saveState').textContent.includes('저장됨')")
    p.reload(); d.wait("window.__sd && window.__sd.S && window.__sd.S.story")
    ok("새로고침해도 고친 글이 남는다", "고양이가 울었다." in d.s("S => S.story") and "새로 넣은 문단." in d.s("S => S.story"))
    # 고치다 바로 엔터 칸으로 가서 이어 쓰기
    d.caret("고양이가 울었다.")
    p.keyboard.type(" 두 번.")
    d.say("듣는다")
    ok("고치다 바로 이어 써도 고친 글을 AI가 본다", "고양이가 울었다. 두 번." in chats("ds")[-1]["body"]["messages"][1]["content"])
    # 다 지우면 세 칸으로
    d.caret("고양이가 울었다.")
    p.keyboard.press("Control+a"); p.keyboard.press("Delete"); p.keyboard.press("Tab")
    p.click("#top .brand")
    p.wait_for_selector("#start:not([hidden])")
    ok("본문을 다 지우면 세 칸이 나온다", d.s("S => S.story") == "" and d.s("S => S.turns.length") == 0)
    ok("오류 없음", not d.errors, d.errors)
    d.cx.close()


def run_fuzz(br):
    """아무렇게나 고쳐도 본문과 차례 자리가 안 어긋나는지"""
    d = Desk(br).enter(); p = d.p
    bad = p.evaluate("""() => {
      const sd = window.__sd, S = sd.S, view = document.querySelector('#storyView');
      let seed = 7; const R = (n) => (seed = (seed * 48271) % 2147483647) % n;
      const word = () => ['비', '상자', '"뛰어."', '골목 끝', '유령이 웃었다.', '▶ 간다', '문', '가 나'][R(8)] + (R(3) ? '' : ' ' + R(100));
      const para = () => Array.from({ length: 1 + R(4) }, word).join(R(6) ? ' ' : '\\n');
      const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
      for (let round = 0; round < 1500; round++) {
        // 차례가 있는 이야기 만들기
        S.story = ''; S.turns = []; S.pics = []; S.sumUpTo = 0;
        const add = (t) => { const b = S.story.replace(/\\s+$/, ''); S.story = b ? b + '\\n\\n' + t : t; return b ? b.length + 2 : 0; };
        for (let k = 1 + R(4); k > 0; k--) { const t = { before: S.story.length }; if (R(2)) add('▶ ' + word()); t.aiStart = add(Array.from({ length: 1 + R(3) }, para).join('\\n\\n')); S.turns.push(t); if (!R(3)) S.pics.push({ k: 'x', at: S.story.length }); }
        const old = sd.paras(S.story).map((x) => x.t), next = old.slice();
        const what = R(5), i = R(next.length);
        if (what === 0) next[i] = (next[i] + ' ' + word()).trim();
        else if (what === 1) next.splice(i, 1 + R(2));
        else if (what === 2) next.splice(i, 0, para());
        else if (what === 3) next.splice(i, 1 + R(3), para(), para());
        else { next[i] = word(); next[R(next.length)] = para(); }
        const marks = S.turns.map((t) => S.story.slice(t.aiStart, t.aiStart + 6)), firstOld = old[0];
        view.innerHTML = ''; for (const t of next) { const e = document.createElement('p'); e.textContent = t; view.append(e); }
        sd.commitView();
        const got = sd.paras(S.story).map((x) => x.t), want = next.flatMap((t) => t.split(/\\n\\s*\\n/)).map((t) => t.trim()).filter(Boolean);
        if (!same(got, want)) return { round, what, why: 'text', got, want };
        let at = 0;
        for (const t of S.turns) { if (t.before < at || t.aiStart < t.before || t.aiStart > S.story.length) return { round, what, why: 'order', turns: S.turns, len: S.story.length }; at = t.before; }
        for (const q of S.pics) if (q.at < 0 || q.at > S.story.length) return { round, what, why: 'pic', at: q.at, len: S.story.length };
        // 문단 하나 안에서만 고쳤으면 모든 차례의 첫머리가 그대로거나 고친 문단이어야 한다
        if (what === 0) { for (let k = 0; k < S.turns.length; k++) { const a = S.turns[k].aiStart; if (a && S.story.slice(a - 2, a) !== '\\n\\n') return { round, why: 'head', a, k, s: S.story }; } }
      }
      return null;
    }""")
    ok("1,500번 아무렇게나 고쳐도 글과 차례가 맞는다", bad is None, json.dumps(bad, ensure_ascii=False)[:600])
    d.cx.close()


def run_picture(br):
    """장면 그리기"""
    mock("slow=6")
    d = Desk(br).enter(); p = d.p
    d.new(); p.click("#bStart"); d.wait("window.__sd.busy"); d.idle()
    p.click("#bDraw")
    p.wait_for_selector("figure.wait")
    ok("그리는 동안 자리가 보인다", "그리는 중" in p.inner_text("figure.wait"))
    p.wait_for_selector("figure[data-k] img[src^=blob]", timeout=20000)
    s = d.s()
    ok("그림이 이야기 끝에 붙는다", len(s["pics"]) == 1 and s["pics"][0]["at"] == len(s["story"]) and s["pics"][0]["w"] == 1216)
    body = [e for e in mock() if e["kind"] == "img/ai/generate-image"][0]["body"]
    pr = body["parameters"]
    ok("노벨AI V4.5로 보낸다", body["model"] == "nai-diffusion-4-5-full" and pr["steps"] == 28 and [pr["width"], pr["height"]] == [1216, 832])
    ok("사람마다 칸이 나뉜다", [c["prompt"].split(",")[0] for c in pr["characterPrompts"]] == ["girl", "boy"] and pr["characterPrompts"][0]["center"]["x"] == 0.3)
    ok("누구나 볼 그림만 부탁한다", "rating:general" in body["input"] and all(x in pr["negative_prompt"] for x in ["nsfw", "nude", "child", "loli", "shota"]))
    ok("태그는 딥시크가 쓴다", any("ONE illustration" in c["body"]["messages"][0]["content"] for c in chats("ds")))
    d.shot("6-picture-pc")
    # 그림이 있어도 글 고치기·이어 쓰기가 된다
    d.say("계속 간다")
    s = d.s()
    ok("이어 쓰면 그림 뒤에 글이 온다", s["pics"][0]["at"] < s["turns"][1]["aiStart"] and p.evaluate("(() => { const k = [...document.querySelector('#storyView').children].map(x => x.tagName); const i = k.indexOf('FIGURE'); return i > 0 && k[i + 1] === 'P'; })()"))
    d.caret("번째 장면이다."); p.keyboard.type(" 잠깐."); p.click("#bEdit")
    s2 = d.s()
    ok("글을 고치면 그림 자리도 따라간다", s2["pics"][0]["at"] == s["pics"][0]["at"] + 4 and "잠깐." in s2["story"], [s["pics"][0]["at"], s2["pics"][0]["at"]])
    d.wait("document.querySelector('#saveState').textContent.includes('저장됨')")
    p.reload(); p.wait_for_selector("figure[data-k] img[src^=blob]", timeout=15000)
    d.wait("document.querySelector('figure[data-k] img').naturalWidth === 1216")
    ok("새로고침하면 쓰던 이야기와 그림이 그대로 나온다", d.s("S => S.id") == s2["id"])
    k = d.s("S => S.pics[0].k")
    p.click("figure[data-k]")
    p.wait_for_selector("#modal.on .picbox img[src^=blob]")
    ok("그림을 누르면 크게 보인다", not p.evaluate("document.activeElement === document.querySelector('#storyView')"))
    d.shot("7-picture-open-pc")
    p.fill("#pAsk", "둘이 마주 보게"); p.click("#modal [data-a=re]")
    d.wait("k => window.__sd.S.pics[0].k !== k && !window.__sd.drawing", k, ms=20000)
    ok("이렇게 고쳐 줘로 다시 그린다", len(d.s("S => S.pics")) == 1 and "둘이 마주 보게" in chats("ds")[-1]["body"]["messages"][1]["content"])
    p.click("figure[data-k]"); p.click("#modal [data-a=del]")
    ok("그림을 지운다", d.s("S => S.pics.length") == 0 and p.locator("figure").count() == 0)
    # 그리는 동안 이어 써도 된다
    mock("slow=20")
    p.click("#bDraw"); p.wait_for_selector("figure.wait")
    d.say("기다린다")
    d.wait("!window.__sd.drawing", ms=20000)
    s = d.s()
    ok("그리는 동안 이어 써도 그림이 제자리에 붙는다", len(s["pics"]) == 1 and s["pics"][0]["at"] == s["turns"][-1]["before"], [s["pics"][0]["at"], s["turns"][-1]])
    # 다시 쓰기·되돌리기와 그림
    mock("slow=2")
    p.click("#bDraw"); d.wait("window.__sd.S.pics.length === 2 && !window.__sd.drawing")
    p.click("#bRetry"); d.wait("window.__sd.busy"); d.idle()
    s = d.s()
    ok("다시 쓰면 그 글의 그림은 새 글 끝에 붙는다", s["pics"][1]["at"] == len(s["story"]) and p.locator("figure[data-k]").count() == 2 and p.evaluate("document.querySelector('#storyView').lastElementChild.tagName") == "FIGURE")
    p.click("#bUndo")
    ok("되돌리면 그 차례의 그림도 사라진다", p.locator("figure[data-k]").count() == 1 and d.s("S => S.pics.filter(p => p.off).length") == 1)
    p.evaluate("window.__sd.S.pics = window.__sd.S.pics.slice(0, 1)")
    # 딥시크가 엉뚱하게 답하면 그록이 대신
    mock("slow=2&ds=badjson")
    p.click("#bDraw"); d.wait("window.__sd.S.pics.length === 2 && !window.__sd.drawing", ms=20000)
    ok("딥시크가 못 하면 그록이 태그를 쓴다", len(chats("xai")) == 1)
    mock("ds=ok&img=ok")
    ok("오류 없음", not d.errors, d.errors)
    d.cx.close()


CAST = "## 등장인물\n\n**1. 서진 (28세)**\n- 직업: 신입 배달원\n- 말투: \"가, 갈게요.\"\n\n**2. 마루 (41세)**\n- 직업: 선배 배달원\n- 서진과의 관계: 사수"
paste = lambda p, t: p.evaluate("t => { const e = document.querySelector('#castText'); e.focus(); e.value = t; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('paste')); }", t)
images = lambda: [e["body"] for e in mock() if e["kind"] == "img/ai/generate-image"]


def png(w=600, h=900, rgb=(200, 80, 40)):
    import struct, zlib
    raw = b"".join(b"\0" + bytes(rgb) * w for _ in range(h))
    ch = lambda t, x: struct.pack(">I", len(x)) + t + x + struct.pack(">I", zlib.crc32(t + x))
    return b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + ch(b"IDAT", zlib.compress(raw)) + ch(b"IEND", b"")


def run_cast(br):
    """등장인물 카드 · 메인 프롬프트 · 레퍼런스 시트"""
    mock("slow=2")
    d = Desk(br).enter(); p = d.p
    p.click("#bNew"); p.fill("#sSetting", "비 오는 항구 도시.")
    paste(p, CAST)
    p.wait_for_selector(".ccard")
    ok("붙여 넣으면 인물마다 카드로 나뉜다", [c.input_value() for c in p.locator(".cname").all()] == ["서진", "마루"] and "사수" in p.input_value(".ccard:nth-child(2) .cdesc"), d.s("S => S.chars"))
    d.shot("14-cards-start-pc")
    p.click("#bCastText")
    ok("글로도 볼 수 있다", p.is_visible("#castText") and "서진:" in p.input_value("#castText") and "마루:" in p.input_value("#castText"))
    p.click("#bCastText")
    ok("다시 카드로", p.locator(".ccard").count() == 2)
    p.fill(".ccard:nth-child(1) .cdesc", "28세, 신입 배달원. 고양이를 무서워한다.")
    p.click("#bCastAdd"); p.keyboard.type("사장"); p.fill(".ccard:nth-child(3) .cdesc", "55세, 말이 많다.")
    p.click("#bStart"); d.wait("window.__sd.busy"); d.idle()
    u = chats("ds")[-1]["body"]["messages"][1]["content"]
    ok("카드에 적은 대로 AI가 읽는다", "서진: 28세, 신입 배달원. 고양이를 무서워한다." in u and "사장: 55세, 말이 많다." in u)
    ok("시작하면 카드가 옆 칸으로 간다", p.locator("#side .ccard").count() == 3 and p.is_visible("#side .ccard"))
    # 메인 프롬프트: 직접 적은 건 그대로, 빈 건 AI가 채운다
    p.fill(".ccard:nth-child(2) .cprompt", "boy, adult, silver hair, eyepatch, long raincoat")
    p.click("#bDraw"); p.wait_for_selector("figure[data-k] img[src^=blob]", timeout=20000); d.wait("!window.__sd.drawing")
    caps = [c["prompt"] for c in images()[-1]["parameters"]["characterPrompts"]]
    ok("그림에 메인 프롬프트가 그대로 들어간다", any("silver hair, eyepatch" in c for c in caps) and not any("beard" in c for c in caps), caps)
    ok("비어 있던 메인 프롬프트는 AI가 채워 둔다", "black hair" in p.input_value(".ccard:nth-child(1) .cprompt") and d.s("S => S.cast[0].pa").startswith("28세"))
    ok("시트가 없으면 참조 없이 그린다", "director_reference_images" not in images()[-1]["parameters"])
    # 시트 올리기
    p.click(".ccard:nth-child(2) .sheet"); p.wait_for_selector(".sheetbox .nosheet")
    d.shot("15-sheet-empty-pc")
    p.set_input_files("#shFile", {"name": "maru.png", "mimeType": "image/png", "buffer": png()})
    p.wait_for_selector(".sheetbox img[src^=blob]")
    d.shot("16-sheet-pc")
    ok("올린 시트가 카드에 보인다", d.s("S => S.cast[1].ref.w") == 600 and p.locator(".ccard:nth-child(2) .sheet img[src^=blob]").count() == 1)
    p.click(".sheetbox [data-a=x]")
    p.click("#bDraw"); d.wait("window.__sd.S.pics.length === 2 && !window.__sd.drawing")
    pr = images()[-1]["parameters"]
    ok("시트가 있으면 보고 그린다", len(pr["director_reference_images"]) == 1 and len(pr["director_reference_images"][0]) > 1000 and pr["director_reference_descriptions"][0]["caption"]["base_caption"] == "character")
    ok("둘이 나오면 시트를 약하게 쓰고, 서로의 특징을 빼기에 적는다", pr["director_reference_strength_values"] == [0.45] and "silver hair" in pr["characterPrompts"][0]["uc"] and "black hair" in pr["characterPrompts"][1]["uc"] and "adult" not in pr["characterPrompts"][0]["uc"].split(", "), pr["characterPrompts"])
    p.click(".ccard:nth-child(2) .sheet"); p.uncheck("#shOn"); p.click(".sheetbox [data-a=x]")
    p.click("#bDraw"); d.wait("window.__sd.S.pics.length === 3 && !window.__sd.drawing")
    ok("끄면 시트 없이 그린다", "director_reference_images" not in images()[-1]["parameters"])
    # AI로 시트 그리기
    p.click(".ccard:nth-child(3) .sheet"); p.click(".sheetbox [data-a=draw]")
    p.wait_for_selector(".sheetbox .nosheet:has-text('그리는 중')")
    p.wait_for_selector(".sheetbox img[src^=blob]", timeout=20000)
    b = images()[-1]
    ok("AI로 시트를 그린다", "character sheet" in b["input"] and "multiple views" not in b["parameters"]["negative_prompt"] and all(x in b["parameters"]["negative_prompt"] for x in ["nsfw", "nude", "child", "loli", "shota"]) and "black hair" in b["parameters"]["characterPrompts"][0]["prompt"])
    p.click(".sheetbox [data-a=x]")
    ok("시트를 그리면 메인 프롬프트도 채워진다", "black hair" in p.input_value(".ccard:nth-child(3) .cprompt"))
    # 두 사람 다 시트가 있으면 둘 다 (첫째 카드에도 올리고 둘째는 다시 켠다)
    p.click(".ccard:nth-child(1) .sheet"); p.set_input_files("#shFile", {"name": "seojin.png", "mimeType": "image/png", "buffer": png(900, 600, (40, 90, 200))}); p.wait_for_selector(".sheetbox img[src^=blob]"); p.click(".sheetbox [data-a=x]")
    p.click(".ccard:nth-child(2) .sheet"); p.check("#shOn"); p.click(".sheetbox [data-a=x]")
    k = d.s("S => S.pics[0].k")
    p.click("figure[data-k] >> nth=0"); p.click("#modal [data-a=re]"); d.wait("k => window.__sd.S.pics[0].k !== k && !window.__sd.drawing", k)
    pr = images()[-1]["parameters"]
    ok("두 사람 다 시트가 있으면 두 장을 같이 쓴다", len(pr["director_reference_images"]) == 2 and pr["director_reference_images"][0] != pr["director_reference_images"][1] and pr["director_reference_strength_values"] == [0.6, 0.6])
    p.click(".ccard:nth-child(2) .sheet"); p.uncheck("#shOn"); p.click(".sheetbox [data-a=x]")
    d.shot("17-cards-side-pc")
    # 설명을 고치면 AI가 채운 프롬프트는 다음에 새로 만든다
    p.fill(".ccard:nth-child(1) .cdesc", "28세, 이제 머리가 짧다.")
    p.click("#bDraw"); d.wait("window.__sd.S.pics.length === 4 && !window.__sd.drawing")
    known = [c for c in chats("ds") if "ONE illustration" in c["body"]["messages"][0]["content"]][-1]["body"]["messages"][1]["content"]
    ok("설명이 바뀌면 예전 생김새를 안 쓴다", "eyepatch" in known.split("[story")[0] and "black hair" not in known.split("[story")[0].split("[known_looks]")[1].split("사장")[0], known[:600])
    d.wait("document.querySelector('#saveState').textContent.includes('저장됨')")
    p.reload(); p.wait_for_selector(".ccard:nth-child(2) .sheet img[src^=blob]", timeout=15000)
    ok("새로고침해도 카드·프롬프트·시트가 남는다", p.locator(".ccard").count() == 3 and p.input_value(".ccard:nth-child(2) .cprompt").startswith("boy, adult, silver hair") and d.s("S => S.cast[1].ref.on") is False)
    p.click(".ccard:nth-child(3) .cx"); p.click("#modal [data-a=y]")
    ok("인물을 뺀다", p.locator(".ccard").count() == 2 and "사장" not in d.s("S => S.chars"))
    d.wait("document.querySelector('#saveState').textContent.includes('저장됨')")
    # 카드가 없던 때의 이야기: 열기만 해서는 글을 안 바꾼다
    old = {"v": 1, "id": "oldcast001", "title": "카드 없던 이야기", "setting": "배경", "chars": "서진, 28세, 신입.\n마루, 41세, 선배.", "story": "첫 문단.", "turns": [], "pics": [], "looks": {"src": "서진, 28세, 신입.\n마루, 41세, 선배.", "map": {"마루": "boy, adult, gray hair"}}, "ai": {"provider": "deepseek"}, "updated": int(time.time() * 1000) + 90000}
    web.open(urllib.request.Request(SITE + "api/story?id=oldcast001", data=json.dumps(old).encode(), method="PUT", headers={"x-pass": urllib.parse.quote(PASS), "x-title": urllib.parse.quote("카드 없던 이야기"), "x-updated": str(old["updated"])})).read()
    p.evaluate("localStorage.setItem('sd_last', 'oldcast001')"); p.reload(); p.wait_for_selector(".ccard")
    ok("예전 이야기도 카드로 보인다", [c.input_value() for c in p.locator(".cname").all()] == ["서진", "마루"] and p.input_value(".ccard:nth-child(2) .cprompt") == "boy, adult, gray hair")
    ok("열기만 하면 글은 그대로다", d.s("S => S.chars") == old["chars"] and "저장됨" in p.inner_text("#saveState"))
    ok("오류 없음", not d.errors, d.errors)
    d.cx.close()


def run_write(br):
    """글쓰기 설정: 모든 이야기에 똑같이"""
    mock("slow=1")
    d = Desk(br).enter(); p = d.p
    last = lambda: chats("ds")[-1]["body"]["messages"]
    d.new(); p.click("#bStart"); d.wait("window.__sd.busy"); d.idle()
    u = last()[1]["content"]
    ok("처음에는 퍼챈스처럼 쓴다", "서술이 중심이야" in u.split("[이번 차례]")[1] and "약 700자, 문단 3~4개" in u and "서술이 중심" not in last()[0]["content"])
    p.click("#bWrite"); p.wait_for_selector(".wbox")
    d.shot("18-write-pc")
    p.click("[data-feel=talk]"); p.click("[data-seg=len] [data-v=short]"); p.click("[data-seg=pov] [data-v=i]"); p.fill("#wWish", "고양이가 자주 나오게")
    p.click(".wbox [data-a=x]")
    d.say("간다")
    u = last()[1]["content"].split("[이번 차례]")[1]
    ok("바꾼 설정이 다음 글부터 들어간다", all(x in u for x in ["대사가 많은 웹소설", "약 350자", "1인칭", "[글쓰기 바람]", "고양이가 자주"]) and "서술이 중심" not in u, u)
    d.new("다른 배경.", "사람: 30세."); p.click("#bStart"); d.wait("window.__sd.busy"); d.idle()
    ok("다른 이야기에도 똑같이 들어간다", "대사가 많은 웹소설" in last()[1]["content"] and "고양이가 자주" in last()[1]["content"])
    p.wait_for_timeout(900)
    e = Desk(br).enter()
    ok("다른 기기에서도 같은 설정이다", e.p.evaluate("window.__sd.W.feel + window.__sd.W.len + window.__sd.W.pov") == "talkshorti")
    e.p.click("#bWrite"); e.p.click("[data-feel=mine]")
    ok("본보기 글 칸이 나온다", e.p.is_visible("#wSample"))
    long_ = "젖은 우산을 접으며 문을 열자 낡은 종이 냄새가 어깨 위로 천천히 내려앉았고, 나는 그 냄새가 마치 오래 기다린 사람의 손처럼 느껴져 한참을 움직이지 못했다. "
    e.p.fill("#wSample", long_ * 4 + "\n\n" + long_ * 3); e.p.click(".wbox [data-a=x]")
    e.say("본다")
    u = last()[1]["content"].split("[이번 차례]")[1]
    ok("본보기 글을 재서 규칙으로 바꾼다", "젖은 우산을" in u and "꽉 채워 써" in u and "대사는 한 차례에 한두 번만" in u and "비유를 한 차례에 서너 번" in u and "가져오지 마" in u, u[:900])
    e.p.wait_for_timeout(900)
    p.reload(); d.wait("window.__sd && window.__sd.S && window.__sd.W.feel === 'mine'")
    ok("원래 기기로 돌아와도 바뀐 설정이다", "젖은 우산을" in p.evaluate("window.__sd.W.sample"))
    p.click("#dMore > summary"); p.click("#dStyle > summary"); p.fill("#fStyle", "이 이야기는 웃기게")
    d.say("웃는다")
    ok("작가 지시는 이 이야기에만 맨 끝에 붙는다", last()[1]["content"].endswith("이 이야기는 웃기게"))
    p.click("#bWrite"); p.click("[data-feel=deep]"); p.click("[data-seg=len] [data-v=mid]"); p.click("[data-seg=pov] [data-v='']"); p.fill("#wWish", ""); p.click(".wbox [data-a=x]"); p.wait_for_timeout(900)
    ok("오류 없음", not d.errors and not e.errors, [d.errors, e.errors])
    e.cx.close(); d.cx.close()


def run_auto(br):
    """⏩ 계속 쓰기"""
    mock("slow=4")
    d = Desk(br).enter(); p = d.p
    d.new(); p.click("#bStart"); d.wait("window.__sd.busy"); d.idle()
    t0 = d.s("S => S.turns.length")
    mock("slow=40")
    p.fill("#input", "창고 문을 연다"); p.click("#bAuto")
    d.wait("window.__sd.auto && window.__sd.auto.i === 1")
    ok("몇 번째인지 보인다", "1 / 5번째" in p.inner_text("#status") and "1/5" in p.inner_text("#bAuto"), p.inner_text("#status"))
    d.shot("19-auto-pc")
    d.wait("window.__sd.auto && window.__sd.auto.i === 2 && window.__sd.live && window.__sd.live.shown > 5")
    top = p.evaluate("document.querySelector('#paper').scrollTop")
    p.fill("#input", "고양이를 부른다"); p.press("#input", "Enter")
    ok("쓰는 동안 적은 말은 다음 차례를 기다린다", p.input_value("#input") == "" and "고양이를 부른다" in p.evaluate("window.__sd.auto.next"))
    d.wait("!window.__sd.busy && !window.__sd.live", ms=40000)
    s = d.s()
    ok("정한 횟수만큼 이어 쓴다", len(s["turns"]) == t0 + 5 and s["story"].count("딥시크 ") == t0 + 5, [t0, len(s["turns"])])
    ok("첫 차례에 적은 말과 중간에 끼어든 말이 들어간다", [t["input"] for t in s["turns"][t0:]] == ["창고 문을 연다", "", "고양이를 부른다", "", ""], [t["input"] for t in s["turns"]])
    ok("읽던 자리는 그대로다", abs(p.evaluate("document.querySelector('#paper').scrollTop") - top) < 2, [top, p.evaluate("document.querySelector('#paper').scrollTop")])
    ok("다 쓰면 알려 준다", "5번 다 썼어" in p.inner_text("#status") and "계속 쓰기" in p.inner_text("#bAuto"))
    ok("말이 없는 차례는 주인공 행동도 AI가 정한다", "주인공이 할 만한 행동과 말도 네가 정해서" in chats("ds")[-1]["body"]["messages"][1]["content"])
    p.click("#bUndo")
    ok("한 차례씩 되돌릴 수 있다", len(d.s("S => S.turns")) == t0 + 4)
    # 횟수 고르기 · 멈추기
    p.select_option("#fAuto", "20"); mock("slow=16")
    p.click("#bAuto"); d.wait("window.__sd.auto && window.__sd.auto.i === 2 && document.querySelector('#newPart').innerText.length > 15")
    before = len(d.s("S => S.turns"))
    p.click("#bAuto"); d.idle()
    s = d.s()
    ok("멈추면 쓰던 데까지 남기고 끝난다", len(s["turns"]) == before + 1 and "멈췄어" in p.inner_text("#status"), [before, len(s["turns"]), p.inner_text("#status")])
    n = len(chats("ds")); time.sleep(0.6)
    ok("멈춘 뒤에는 AI를 안 부른다", len(chats("ds")) == n)
    p.reload(); d.wait("window.__sd && window.__sd.S")
    ok("고른 횟수를 기억한다", p.input_value("#fAuto") == "20")
    # 잠깐 끊기면 다시, 돈이 없으면 바로 멈춤
    p.select_option("#fAuto", "5"); mock("slow=1&ds=flaky")
    n0 = d.s("S => S.turns.length")
    p.click("#bAuto"); d.wait("!window.__sd.auto", ms=60000); d.idle()
    ok("서버가 잠깐 바쁘면 다시 해 본다", d.s("S => S.turns.length") == n0 + 5, [n0, d.s("S => S.turns.length"), p.inner_text("#status")])
    mock("ds=402")
    p.click("#bAuto"); d.wait("!window.__sd.auto"); d.idle()
    ok("돈이 없으면 한 번만 부르고 멈춘다", len(chats("ds")) == 1 and "Top Up" in p.inner_text("#toasts") and d.s("S => S.turns.length") == n0 + 5)
    mock("ds=ok")
    ok("오류 없음", not d.errors, d.errors)
    d.cx.close()


def run_trouble(br):
    """멈추기·끊김·돈 없음·예전 이야기"""
    mock("slow=30")
    d = Desk(br).enter(); p = d.p
    d.new(); p.click("#bStart")
    d.wait("document.querySelector('#newPart') && document.querySelector('#newPart').innerText.length > 20")
    p.click("#bStop"); d.idle()
    s = d.s()
    ok("멈추면 거기까지 쓴 글은 남는다", 15 < len(s["story"]) < 120 and "멈췄어" in p.inner_text("#status"), [len(s["story"]), p.inner_text("#status")])
    time.sleep(0.5)
    ok("멈추면 AI도 그만 쓴다", any(e["kind"] == "gone" for e in mock()))
    mock("slow=4&ds=cut")
    d.say("")
    ok("끊겨도 받은 데까지 남는다", "연결이 끊겨서" in p.inner_text("#status") and len(d.s("S => S.turns")) == 2)
    mock("ds=len")
    d.say("")
    ok("줄마다 문단이 되고, 길이가 차서 잘린 문장은 뺀다", d.s("S => S.story").endswith('첫 줄이다.\n\n"둘째 줄."'), repr(d.s("S => S.story")[-60:]))
    mock("ds=402")
    before = d.s("S => S.story")
    p.fill("#input", "돈이 없다"); p.press("#input", "Enter"); p.wait_for_selector("#toasts .bad"); d.idle()
    ok("딥시크 돈이 없으면 어디서 충전할지 알려 준다", "Top Up" in p.inner_text("#toasts") and d.s("S => S.story") == before and p.input_value("#input") == "돈이 없다")
    # 노벨AI로 바꾸기 + 쓰는 대로 못 보내면 예전처럼
    mock("ds=ok&nai=nostream")
    p.click("#status")
    d.wait("document.querySelector('#dsMoney').textContent.includes('$1.98')")
    ok("딥시크에 남은 돈이 보인다", p.is_visible("#dsMoney"))
    p.select_option("#fProv", "novelai")
    ok("다른 AI면 남은 돈을 감춘다", not p.is_visible("#dsMoney"))
    d.say("노벨로 간다")
    b = [c["body"]["stream"] for c in chats("nai")]
    ok("노벨AI가 쓰는 대로를 못 받으면 한 번에 받는다", b == [True, False] and "노벨 " in d.s("S => S.story"), b)
    mock("nai=ok&slow=2")
    p.evaluate("window.__sd.noStream.clear()")
    d.say("한 번 더")
    ok("노벨AI도 쓰는 대로 보인다", [c["body"]["stream"] for c in chats("nai")] == [True] and "<think>" not in d.s("S => S.story"))
    d.new("노벨 말고.", "사람.")
    ok("AI를 직접 고르면 새 이야기도 그걸로", d.s("S => S.ai.provider") == "novelai")
    ok("오류 없음", not d.errors, d.errors)
    d.cx.close()

    # 딥시크가 없던 때의 이야기: 한 번만 묻는다
    d = Desk(br); p = d.p
    d.cx.add_init_script("if (!localStorage.getItem('sd_ai_default')) localStorage.setItem('sd_ai_default', JSON.stringify({provider:'novelai',len:'mid',temp:0.85}))")
    old = {"v": 1, "id": "oldstory01", "title": "옛 이야기", "setting": "옛 배경", "chars": "옛 사람", "style": "", "notes": "", "summary": "- 옛 줄거리", "sumUpTo": 12, "story": "첫 문단이다. 길다.\n\n▶ 간다\n\n둘째 문단이다.", "turns": [{"before": 11, "input": "간다", "aiStart": 19}], "ai": {"provider": "novelai", "model": "", "len": "long", "temp": 0.9}, "updated": int(time.time() * 1000) + 60000}
    req = urllib.request.Request(SITE + "api/story?id=oldstory01", data=json.dumps(old).encode(), method="PUT", headers={"x-pass": urllib.parse.quote(PASS), "x-title": urllib.parse.quote("옛 이야기"), "x-updated": str(old["updated"])})
    web.open(req).read()
    p.goto(SITE); p.fill("#lockPass", PASS); p.check("#lockRemember"); p.click("#lockGo")
    p.wait_for_selector("#modal.on")
    ok("쓰던 이야기를 딥시크로 바꿀지 묻는다", "딥시크가 연결됐어" in p.inner_text("#modal") and "옛 이야기" in p.inner_text("#modal"))
    d.shot("8-ask-pc")
    p.click("#modal [data-a=n]")
    ok("아니라고 하면 그대로 둔다", d.s("S => S.ai.provider") == "novelai" and d.s("S => S.story") == old["story"] and d.s("S => S.chars") == "옛 사람")
    p.reload(); d.wait("window.__sd && window.__sd.S")
    time.sleep(0.4)
    ok("다시 묻지 않는다", not p.is_visible("#modal.on"))
    p.click("#status"); p.select_option("#fProv", "deepseek")
    d.say("")
    u = chats("ds")[-1]["body"]["messages"][1]["content"]
    ok("딥시크로 바꾸면 접어 둔 앞부분도 원래 글로 본다", "첫 문단이다. 길다." in u and "옛 줄거리" in u)
    p.click("#bNew")
    ok("새 이야기는 딥시크로", d.s("S => S.ai.provider") == "deepseek")
    ok("오류 없음", not d.errors, d.errors)
    d.cx.close()


def run_memory(br):
    """긴 이야기: 앞부분을 줄거리로 접기 · 아비스도 그대로 열리는지"""
    mock("slow=1")
    d = Desk(br).enter(); p = d.p
    p.evaluate("Object.assign(window.__sd.BUDGET, {deepseek: 6500})")
    d.new("길게길게 쓰는 배경.", "서진: 28세.")
    p.click("#bStart"); d.wait("window.__sd.busy"); d.idle()
    for k in range(8):
        d.say("%d번째로 간다" % (k + 1))
        if d.s("S => S.sumUpTo") > 0:
            break
    s = d.s()
    ok("이야기가 길어지면 앞부분을 줄거리로 접는다", s["sumUpTo"] > 0 and "새벽 전에 배달" in s["summary"], [len(s["story"]), s["sumUpTo"]])
    u = chats("ds")[-1]["body"]["messages"][1]["content"]
    ok("줄거리와 최근 내용을 같이 보여 준다", "[지난 줄거리]\n- 서진이" in u and "앞부분은 지난 줄거리에" in u and len(u) < 7600, len(u))
    ok("접은 자리가 화면에 표시된다", p.locator(".summark").count() == 1)
    d.caret("번째 장면이다."); p.keyboard.type(" 앞을 고친다."); p.click("#bEdit")
    s2 = d.s()
    ok("접은 앞부분을 고쳐도 자리가 맞는다", s2["sumUpTo"] == s["sumUpTo"] + 8 and s2["story"][s2["sumUpTo"]:] == s["story"][s["sumUpTo"]:])
    p.click("#bUndo")
    ok("되돌리면 줄거리도 돌아간다", d.s("S => S.sumUpTo") == 0 and d.s("S => S.summary") == "")
    ok("오류 없음", not d.errors, d.errors)
    q = d.cx.new_page(); errs = []
    q.on("pageerror", lambda e: errs.append(str(e)))
    q.goto(SITE + "abyss/"); q.wait_for_timeout(1500)
    ok("아비스도 그대로 열린다", not errs and "아비스" in q.title() + q.inner_text("body"), [errs, q.title()])
    d.cx.close()


def run_phone(br):
    """폰 화면"""
    mock("slow=4")
    d = Desk(br, phone=True).enter(); p = d.p
    p.tap("#bNew")
    d.shot("9-start-phone")
    ok("폰에서도 세 칸이 바로 보인다", p.is_visible("#sSetting") and p.evaluate("document.documentElement.scrollWidth") <= 390)
    p.fill("#sIdea", "유령 택배"); p.tap("#bFill"); d.wait("window.__sd.busy"); d.idle()
    d.shot("10-filled-phone")
    p.tap("#bStart"); d.wait("window.__sd.busy"); d.idle()
    d.shot("11-story-phone")
    ok("버튼이 화면 밖으로 안 나간다", p.evaluate("[...document.querySelectorAll('.cbtns .btn')].filter(b => !b.hidden).every(b => b.getBoundingClientRect().right <= 390)"))
    p.tap("#bDraw"); p.wait_for_selector("figure[data-k] img[src^=blob]", timeout=20000)
    p.wait_for_timeout(300)
    d.shot("12-picture-phone")
    p.tap("#bSide"); p.wait_for_timeout(350); d.shot("13-side-phone")
    ok("옆 칸에 배경·등장인물이 보인다", p.is_visible("#fSetting") and "항구" in p.input_value("#fSetting") and p.locator("#side .ccard").count() == 2)
    p.locator("#side .ccard").nth(1).scroll_into_view_if_needed(); d.shot("20-cards-phone")
    p.mouse.click(385, 400); p.wait_for_timeout(300)
    p.tap("#bWrite"); p.wait_for_selector(".wbox"); d.shot("21-write-phone")
    ok("폰에서도 글쓰기 설정이 화면 안에 들어온다", p.evaluate("(() => { const r = document.querySelector('.mbox').getBoundingClientRect(); return r.left >= 0 && r.right <= 390 && [...document.querySelectorAll('.wbox button')].every(b => b.getBoundingClientRect().right <= 390); })()"))
    p.tap(".wbox [data-a=x]")
    ok("입력줄과 머리줄이 화면 안에 들어온다", p.evaluate("[...document.querySelectorAll('.crow > *, #top > *, #top .tools button')].filter(b => b.offsetWidth).every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= 390; }) && document.querySelector('#input').offsetWidth > 130"), p.evaluate("[document.querySelector('#input').offsetWidth, document.querySelector('#selStory').offsetWidth]"))
    p.tap("#bAuto"); d.wait("window.__sd.auto && window.__sd.auto.i === 2"); d.shot("22-auto-phone"); p.tap("#bStop"); d.idle()
    ok("오류 없음", not d.errors, d.errors)
    d.cx.close()


def servers():
    log = open(tempfile.mkstemp(suffix=".log")[1], "w")
    vars_ = [x for k, v in FAKE.items() for x in ("--var", k + ":" + v)]
    run = [subprocess.Popen(c, cwd=ROOT, stdout=log, stderr=log, start_new_session=True) for c in (
        ["node", "tests/mock-ai.mjs", "9911"],
        ["npx", "wrangler", "dev", "--ip", "127.0.0.1", "--port", "8791", "--persist-to", tempfile.mkdtemp(), *vars_])]
    for _ in range(120):
        try:
            web.open(SITE).read(); mock()
            return run
        except OSError:
            time.sleep(0.5)
    raise SystemExit("서버가 안 켜졌어: " + log.name)


if __name__ == "__main__":
    import os, signal
    run = servers()
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch(args=["--no-proxy-server"])
            only = [a[2:] for a in sys.argv if a.startswith("--")]
            for f in (run_start, run_edit, run_fuzz, run_picture, run_cast, run_write, run_auto, run_trouble, run_memory, run_phone):
                if only and f.__name__[4:] not in only:
                    continue
                print("—", f.__doc__)
                f(br)
            br.close()
        print("모두 통과:", done[0])
    finally:
        for r in run:
            os.killpg(r.pid, signal.SIGTERM)
