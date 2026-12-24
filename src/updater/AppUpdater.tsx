import { getVersion } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, Update } from "@tauri-apps/plugin-updater";
import { useCallback, useEffect, useRef, useState } from "react";
import { ReleaseNotes } from "./ReleaseNotes";
import "./AppUpdater.css";

export const CHECK_FOR_UPDATES_EVENT = "arrakis-check-for-updates";

type Status = "idle" | "checking" | "available" | "downloading" | "current" | "error";

export function AppUpdater() {
  const [status, setStatus] = useState<Status>("idle");
  const [visible, setVisible] = useState(false);
  const [version, setVersion] = useState<string>();
  const [currentVersion, setCurrentVersion] = useState<string>();
  const [notes, setNotes] = useState<string>();
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [errorDetails, setErrorDetails] = useState("");
  const updateRef = useRef<Update | null>(null);

  const findUpdate = useCallback(async (manual = false) => {
    if (manual) {
      setVisible(true);
      setStatus("checking");
      setMessage("");
      setErrorDetails("");
    }
    if (!isTauri()) {
      if (manual) {
        setStatus("error");
        setMessage("Update checks are available in the installed desktop app.");
      }
      return;
    }
    try {
      const installed = await getVersion();
      setCurrentVersion(installed);
      const available = await check({ timeout: 20_000 });
      if (!available) {
        if (manual) {
          setStatus("current");
          setMessage(`Arrakis ${installed} is the newest version.`);
        }
        return;
      }
      if (updateRef.current) await updateRef.current.close();
      updateRef.current = available;
      setVersion(available.version);
      setNotes(available.body);
      setStatus("available");
      setVisible(true);
    } catch (cause) {
      console.error("Arrakis could not check for updates", cause);
      if (manual) {
        const detail = cause instanceof Error ? cause.message : String(cause);
        setStatus("error");
        setErrorDetails(detail);
        setMessage(/not allowed|denied|permission/i.test(detail)
          ? "This installation cannot access the updater. Install the latest Arrakis release manually to restore updates."
          : "Arrakis could not check for updates. Try again, or view the error details below.");
      }
    }
  }, []);

  useEffect(() => {
    const requestCheck = () => void findUpdate(true);
    window.addEventListener(CHECK_FOR_UPDATES_EVENT, requestCheck);
    const timer = window.setTimeout(() => void findUpdate(false), 4_000);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(CHECK_FOR_UPDATES_EVENT, requestCheck);
      void updateRef.current?.close();
    };
  }, [findUpdate]);

  async function installUpdate() {
    const available = updateRef.current;
    if (!available) return;
    setStatus("downloading");
    setProgress(0);
    setMessage("");
    setErrorDetails("");
    let downloaded = 0;
    let total = 0;
    try {
      await available.downloadAndInstall((event) => {
        if (event.event === "Started") total = event.data.contentLength ?? 0;
        if (event.event === "Progress") downloaded += event.data.chunkLength;
        if (event.event === "Finished") setProgress(100);
        else if (total > 0) setProgress(Math.min(99, Math.round((downloaded / total) * 100)));
      });
      await relaunch();
    } catch (cause) {
      console.error("Arrakis could not install the update", cause);
      setStatus("error");
      setMessage("The update could not be completed. View the error details below, or install the latest release manually.");
      setErrorDetails(cause instanceof Error ? cause.message : String(cause));
    }
  }

  if (!visible) return null;
  const canClose = status !== "downloading";
  const heading = status === "available" || status === "downloading"
    ? `Arrakis ${version} is ready`
    : status === "checking" ? "Looking for updates"
      : status === "current" ? "You’re up to date" : "Update check failed";

  return <div className="update-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && canClose) setVisible(false); }}>
    <section className="update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-title">
      <header><small>ARRAKIS UPDATE</small>{canClose && <button onClick={() => setVisible(false)} aria-label="Close update dialog">×</button>}</header>
      <div className="update-mark" aria-hidden="true"><span>↟</span></div>
      <h2 id="update-title">{heading}</h2>
      {status === "checking" && <p>Checking the release shelf for a newer edition…</p>}
      {(status === "current" || status === "error") && <p>{message}</p>}
      {status === "error" && errorDetails && <details className="update-error-details"><summary>Error details</summary><pre>{errorDetails}</pre></details>}
      {(status === "available" || status === "downloading") && <>
        <p className="update-version">You’re using {currentVersion}. This update will download securely and reopen the app when it is finished.</p>
        {notes && <ReleaseNotes source={notes} />}
      </>}
      {status === "downloading" && <div className="update-progress" aria-label={`Update ${progress}% downloaded`}><i style={{ width: `${progress}%` }} /><span>{progress ? `${progress}%` : "Preparing download…"}</span></div>}
      <footer>
        {status === "available" && <><button className="update-later" onClick={() => setVisible(false)}>Later</button><button className="update-install" onClick={installUpdate}>Download and restart</button></>}
        {(status === "current" || status === "error") && <button className="update-install" onClick={() => setVisible(false)}>Done</button>}
      </footer>
    </section>
  </div>;
}
