import ReactDOM from "react-dom/client";
import App from "./App";
import { init } from "./api";
import { applyLook } from "./palettes";
import "./style.css";
applyLook();
init().then(() => ReactDOM.createRoot(document.getElementById("root")!).render(<App />));
