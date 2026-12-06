import ReactDOM from "react-dom/client";
import App from "./App";
import { AppThemeProvider } from "./theme/AppThemeProvider";
import "./ThemeOverrides.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <AppThemeProvider><App /></AppThemeProvider>,
);
