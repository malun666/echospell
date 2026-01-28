import { useEffect, useMemo, useRef, useState } from "react";

const parseWords = (input) =>
  input
    .split(/[\n,，]/)
    .map((word) => word.trim())
    .filter(Boolean);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const speak = (word, runIdRef, runId, rate) =>
  new Promise((resolve) => {
    if (runIdRef.current !== runId) {
      resolve(false);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(word);
    utterance.rate = rate;
    utterance.onend = () => resolve(true);
    utterance.onerror = () => resolve(true);
    window.speechSynthesis.speak(utterance);
  });

import { Helmet } from "react-helmet-async";

export default function App() {
  const [wordInput, setWordInput] = useState("");
  const [repeatCount, setRepeatCount] = useState(2);
  const [intervalMs, setIntervalMs] = useState(900);
  const [rate, setRate] = useState(1);
  const [sessionState, setSessionState] = useState("idle");
  const [results, setResults] = useState([]);
  const [phonetics, setPhonetics] = useState({});
  const [definitions, setDefinitions] = useState({});
  const [phoneticState, setPhoneticState] = useState({
    loading: false,
    error: "",
  });
  const runIdRef = useRef(0);
  const phoneticsRef = useRef({});

  const words = useMemo(() => parseWords(wordInput), [wordInput]);
  const isSpeechSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;
  const canStart =
    isSpeechSupported && words.length > 0 && sessionState !== "running";

  const mergePhonetics = (updates) => {
    setPhonetics((prev) => {
      const merged = { ...prev, ...updates };
      phoneticsRef.current = merged;
      return merged;
    });
  };

  const mergeDefinitions = (updates) => {
    setDefinitions((prev) => ({ ...prev, ...updates }));
  };

  useEffect(() => {
    const uniqueWords = Array.from(new Set(words));
    if (uniqueWords.length === 0) {
      setPhoneticState({ loading: false, error: "" });
      return undefined;
    }

    let cancelled = false;
    const controller = new AbortController();

    const fetchPhonetics = async () => {
      setPhoneticState({ loading: true, error: "" });

      const updates = {};
      await Promise.all(
        uniqueWords.map(async (word) => {
          if (phoneticsRef.current[word]) return;
          try {
            const response = await fetch(
              `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
              { signal: controller.signal }
            );
            if (!response.ok) {
              updates[word] = "";
              return;
            }
            const data = await response.json();
            const entry = Array.isArray(data) ? data[0] : null;
            const phonetic =
              entry?.phonetics?.find((item) => item.text)?.text ||
              entry?.phonetic ||
              "";
            const firstMeaning = entry?.meanings?.[0]?.definitions?.[0];
            const meaning = firstMeaning?.definition || "";
            const example = firstMeaning?.example || "";
            updates[word] = phonetic;
            mergeDefinitions({
              [word]: {
                meaning,
                example,
              },
            });
          } catch (error) {
            if (error?.name !== "AbortError") {
              updates[word] = "";
            }
          }
        })
      );

      if (cancelled) return;
      mergePhonetics(updates);
      setPhoneticState({ loading: false, error: "" });
    };

    fetchPhonetics();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [words]);

  const stopDictation = () => {
    runIdRef.current += 1;
    window.speechSynthesis.cancel();
    setSessionState("idle");
  };

  const runDictation = async (list) => {
    runIdRef.current += 1;
    const runId = runIdRef.current;

    setResults(list.map((word) => ({ word, isWrong: false })));
    setSessionState("running");

    for (const word of list) {
      if (runIdRef.current !== runId) return;

      for (let i = 0; i < repeatCount; i += 1) {
        if (runIdRef.current !== runId) return;
        await speak(word, runIdRef, runId, rate);
        if (runIdRef.current !== runId) return;
        if (i < repeatCount - 1) {
          await sleep(intervalMs);
        }
      }

      await sleep(intervalMs);
    }

    if (runIdRef.current === runId) {
      setSessionState("finished");
    }
  };

  const handleStart = () => {
    if (!isSpeechSupported) return;
    if (sessionState === "paused") {
      window.speechSynthesis.resume();
      setSessionState("running");
      return;
    }
    window.speechSynthesis.cancel();
    runDictation(words);
  };

  const handlePause = () => {
    if (!isSpeechSupported) return;
    window.speechSynthesis.pause();
    setSessionState("paused");
  };

  const retryWrong = () => {
    if (!isSpeechSupported) return;
    const wrongWords = results.filter((item) => item.isWrong).map((item) => item.word);
    if (wrongWords.length === 0) return;
    window.speechSynthesis.cancel();
    runDictation(wrongWords);
  };

  const markWrong = (index) => {
    setResults((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, isWrong: !item.isWrong } : item
      )
    );
  };

  return (
    <div className="page">
      <Helmet>
        <title>EchoSpell - 在线单词听写助手 | 英语听写练习软件</title>
        <meta
          name="description"
          content="EchoSpell 是一款免费的在线英语单词听写工具，支持自动朗读、重复播放、间隔控制。内置权威词典发音和释义，帮助学生和英语学习者高效练习听写，支持错误单词针对性复习。"
        />
        <meta
          name="keywords"
          content="单词听写,英语听写,在线听写软件,英语学习工具,背单词,自动朗读,听写练习,EchoSpell,English Dictation"
        />
        <meta property="og:title" content="EchoSpell - 您的私人单词听写助教" />
        <meta
          property="og:description"
          content="自动朗读、智能间隔、错误复习。EchoSpell 帮助您轻松搞定英语单词听写任务。"
        />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="EchoSpell" />
        <link rel="canonical" href="https://echospell.pages.dev/" />
      </Helmet>
      <header className="hero">
        <div className="hero-brand">
          <img src="/logo.svg" alt="Logo" className="logo" />
          <p className="eyebrow">EchoSpell</p>
        </div>
        <h1>单词听写助手</h1>
        <p className="subtitle">
          输入单词，点击开始听写，自动朗读并支持重复与间隔控制。
        </p>
      </header>

      <div className="content-grid">
        <div className="left-column">
          <section className="panel">
            <div className="panel-header">
              <h2>听写词库</h2>
              <span className="badge">{words.length} 个单词</span>
            </div>
            <textarea
              value={wordInput}
              onChange={(event) => setWordInput(event.target.value)}
              placeholder="每行一个单词，或用逗号分隔"
              rows={12}
            />
            <div className="hint">
              支持中文逗号和英文逗号，自动去掉多余空格。音标来自 dictionaryapi.dev。
            </div>
            {!isSpeechSupported && (
              <div className="notice">
                当前浏览器不支持语音合成，请使用最新的 Chrome 或 Edge。
              </div>
            )}
            {phoneticState.loading && words.length > 0 && (
              <div className="hint">正在获取音标…</div>
            )}
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2>听写记录</h2>
              <span className="hint">
                播放完成后勾选错误的单词，可再次听写。
              </span>
            </div>
            {results.length === 0 ? (
              <div className="empty">还没有开始听写。</div>
            ) : (
              <ul className="result-list">
                {results.map((item, index) => (
                  <li key={`${item.word}-${index}`} className={item.isWrong ? "wrong" : ""}>
                    <button type="button" onClick={() => markWrong(index)}>
                      {item.isWrong ? "错误" : "正确"}
                    </button>
                    <div className="word-info">
                      <div className="word-line">
                        <span className="word-text">{item.word}</span>
                        {phonetics[item.word] && (
                          <span className="phonetic">{phonetics[item.word]}</span>
                        )}
                      </div>
                      {definitions[item.word]?.meaning && (
                        <div className="meaning">
                          释义：{definitions[item.word].meaning}
                        </div>
                      )}
                      {definitions[item.word]?.example && (
                        <div className="example">
                          例句：{definitions[item.word].example}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="right-column">
          <section className="panel">
            <div className="panel-header">
              <h2>播放设置</h2>
              <span className={`status ${sessionState}`}>
                {sessionState === "idle" && "待开始"}
                {sessionState === "running" && "播放中"}
                {sessionState === "paused" && "已暂停"}
                {sessionState === "finished" && "已完成"}
              </span>
            </div>
            <div className="controls-stack">
              <label>
                <div className="label-row">
                  <span>重复次数</span>
                  <strong>{repeatCount}</strong>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={repeatCount}
                  onChange={(event) =>
                    setRepeatCount(Math.max(1, Number(event.target.value) || 1))
                  }
                />
              </label>
              <label>
                <div className="label-row">
                  <span>间隔时间</span>
                  <strong>{intervalMs}ms</strong>
                </div>
                <input
                  type="range"
                  min={300}
                  max={3000}
                  step={100}
                  value={intervalMs}
                  onChange={(event) =>
                    setIntervalMs(Math.max(300, Number(event.target.value) || 300))
                  }
                />
              </label>
              <label>
                <div className="label-row">
                  <span>语速</span>
                  <strong>{rate.toFixed(1)}x</strong>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.4}
                  step={0.1}
                  value={rate}
                  onChange={(event) => setRate(Number(event.target.value))}
                />
              </label>
            </div>

            <div className="actions-stack">
              <button className="primary" onClick={handleStart} disabled={!canStart}>
                {sessionState === "paused" ? "继续听写" : "开始听写"}
              </button>
              <div className="secondary-actions">
                <button
                  className="ghost"
                  onClick={handlePause}
                  disabled={sessionState !== "running"}
                >
                  暂停
                </button>
                <button className="ghost" onClick={stopDictation} disabled={sessionState === "idle"}>
                  结束
                </button>
              </div>
              <button
                className="secondary"
                onClick={retryWrong}
                disabled={results.every((item) => !item.isWrong)}
              >
                只听写错误单词
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
