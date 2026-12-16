"""Streamlit deployment entrypoint for the Kosi Flood Watch dashboard."""
from pathlib import Path
from functools import lru_cache
import base64
import html
import json
import mimetypes
import re

ROOT = Path(__file__).resolve().parent

def local_path(relative):
    path = (ROOT / relative).resolve()
    if not path.is_relative_to(ROOT) or not path.is_file():
        raise FileNotFoundError(f"Missing dashboard file: {relative}")
    return path

def data_uri(relative):
    path = local_path(relative)
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode("ascii")

def safe_script(source):
    # Preserve trusted static JS without closing the enclosing HTML script tag.
    return re.sub(r"</script", lambda m: "<\\/script", source, flags=re.I)

@lru_cache(maxsize=1)
def build_dashboard():
    page = local_path("index.html").read_text(encoding="utf-8")
    # The website itself continues using ordinary relative assets on GitHub Pages.
    # The Streamlit iframe is self-contained; all local scripts, images and CSS are embedded.
    page = re.sub(r'<link rel="stylesheet" href="([^"]+)">', 
                  lambda m: "<style>" + local_path(m[1]).read_text(encoding="utf-8") + "</style>", page)
    page = re.sub(r'<script src="([^"]+)"></script>',
                  lambda m: "<script>\n" + safe_script(local_path(m[1]).read_text(encoding="utf-8")) + "\n</script>", page)
    images = {}
    def image_replace(m):
        name = m[1]
        images[name] = images.get(name) or data_uri(name)
        return 'src="' + html.escape(images[name], quote=True) + '"'
    page = re.sub(r'src="(assets/[^"]+)"', image_replace, page)
    # The research event explorer dynamically swaps among these embedded images.
    event_images = {f"assets/flood_event_{key}.png": images.get(f"assets/flood_event_{key}.png") or data_uri(f"assets/flood_event_{key}.png")
                    for key in ("3365", "3854", "4174")}
    page = page.replace("</head>", '<script>window.KOSI_ASSETS=' + json.dumps(event_images) + ';</script></head>', 1)
    # Embedded documents and data links remain downloadable in the iframe.
    def link_replace(m):
        relative = m[1]
        return 'href="' + html.escape(data_uri(relative), quote=True) + '" download="' + html.escape(Path(relative).name, quote=True) + '"'
    page = re.sub(r'href="((?:data|docs|assets)/[^"]+)"(?:\s+download(?:="[^"]*")?)?', link_replace, page)
    # A fragment hyperlink inside a srcdoc iframe may resolve against its parent
    # Streamlit URL. Prevent navigation to the app itself: scroll this document.
    page_navigation = r"""
<script>
document.addEventListener("click", function (event) {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link) return;
    const href = link.getAttribute("href") || "";
    if (href.startsWith("#")) {
        event.preventDefault();
        const id = href.slice(1);
        const target = document.getElementById(id);
        if (!target) return;
        // Allow the existing link's own GIS/filter handler to run first.
        requestAnimationFrame(function () {
            const scroller = document.scrollingElement || document.documentElement;
            const nav = document.querySelector(".nav");
            const offset = nav ? nav.getBoundingClientRect().height + 10 : 10;
            const top = Math.max(0, scroller.scrollTop + target.getBoundingClientRect().top - offset);
            scroller.scrollTo({top: top, behavior: "smooth"});
        });
    } else if (/^https?:[/][/]/i.test(href)) {
        // Source websites open separately, keeping the research app intact.
        link.setAttribute("target", "_blank");
        link.setAttribute("rel", "noopener noreferrer");
    }
}, true);
</script>
"""
    page = page.replace("</body>", page_navigation + "</body>", 1)
    return page

def main():
    import streamlit as st
    st.set_page_config(page_title="Kosi Flood Watch | Khagaria", page_icon="🌊", layout="wide")
    try:
        dashboard = build_dashboard()
    except FileNotFoundError as exc:
        st.error(str(exc))
        st.info("Apply the complete GitHub update and push all project files.")
        st.stop()
    st.markdown("""<style>
    .block-container {padding-top: 3.75rem; padding-bottom: 0.5rem; max-width: 100%; padding-left: 0.6rem; padding-right: 0.6rem;}
    </style>""", unsafe_allow_html=True)
    # Fixed scrollable iframe keeps its internal navigation and expanded-map behavior intact.
    dashboard_tab, inputs_tab = st.tabs(["Research dashboard & GIS", "Live inputs & water-level research"])
    with dashboard_tab:
        st.iframe(dashboard, height=920, alt="Interactive Kosi flood research dashboard")
    with inputs_tab:
        from live_panel import show
        show()

if __name__ == "__main__":
    main()
