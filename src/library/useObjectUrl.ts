import { useEffect, useState } from "react";

export function useObjectUrl(data?: Blob | ArrayBuffer, type?: string) {
  const [url, setUrl] = useState<string>();

  useEffect(() => {
    if (!data) return;
    const blob = data instanceof Blob ? data : new Blob([data], { type: type || "image/jpeg" });
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [data, type]);

  return url;
}
