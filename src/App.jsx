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

export default function App() {
  const [wordInput, setWordInput] = useState("");
  const [repeatCount, setRepeatCount] = useState(2);
  const [intervalMs, setIntervalMs] = useState(900);
  const [rate, setRate] = useState(1);
  const [sessionState, setSessionState] = useState("idle");
  const [results, setResults] = useState([]);
  const [phonetics, setPhonetics] = useState({});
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
            updates[word] = phonetic;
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
      <header className="hero">
        <p className="eyebrow">EchoSpell</p>
        <h1>单词听写助手</h1>
        <p className="subtitle">
          输入单词，点击开始听写，自动朗读并支持重复与间隔控制。
        </p>
      </header>

      <section className="panel">
        <div className="panel-header">
          <h2>听写词库</h2>
          <span className="badge">{words.length} 个单词</span>
        </div>
        <textarea
          value={wordInput}
          onChange={(event) => setWordInput(event.target.value)}
          placeholder="每行一个单词，或用逗号分隔"
          rows={8}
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
          <h2>播放设置</h2>
          <span className={`status ${sessionState}`}>
            {sessionState === "idle" && "待开始"}
            {sessionState === "running" && "播放中"}
            {sessionState === "paused" && "已暂停"}
            {sessionState === "finished" && "已完成"}
          </span>
        </div>
        <div className="controls">
          <label>
            <span>重复次数</span>
            <input
              type="number"
              min={1}
              max={5}
              value={repeatCount}
              onChange={(event) =>
                setRepeatCount(Math.max(1, Number(event.target.value) || 1))
              }
            />
          </label>
          <label>
            <span>间隔时间 (毫秒)</span>
            <input
              type="number"
              min={300}
              step={100}
              value={intervalMs}
              onChange={(event) =>
                setIntervalMs(Math.max(300, Number(event.target.value) || 300))
              }
            />
          </label>
          <label>
            <span>语速</span>
            <input
              type="range"
              min={0.6}
              max={1.4}
              step={0.1}
              value={rate}
              onChange={(event) => setRate(Number(event.target.value))}
            />
            <strong>{rate.toFixed(1)}x</strong>
          </label>
        </div>

        <div className="actions">
          <button className="primary" onClick={handleStart} disabled={!canStart}>
            {sessionState === "paused" ? "继续听写" : "开始听写"}
          </button>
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
          <button
            className="secondary"
            onClick={retryWrong}
            disabled={results.every((item) => !item.isWrong)}
          >
            只听写错误单词
          </button>
        </div>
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
                <span>{item.word}</span>
                {phonetics[item.word] && (
                  <span className="phonetic">{phonetics[item.word]}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
