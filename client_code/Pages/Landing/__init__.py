from anvil import *
import anvil.js
from anvil.js import window

from ._anvil_designer import LandingTemplate
from ... import catalog, state


class Landing(LandingTemplate):
    """#landing, the hub's front page. The hero is the building you can walk into: a path-traced street
    with fourteen lit suites and a split-flap lobby board; pointing lights a window and its row, a click flies into that
    suite's 360-degree room, with notes, a lift panel, a day/evening switch and the app's Open link (engine:
    theme/assets/lobby3d.js, window.AOLobby, started and stopped here). Then short addresses and the seven
    own domains, the app list with section filters, how it works, FAQ. Every app link goes through the hub's redirect
    (/<key>), never straight to the app, so visits are counted and an admin can point the subdomain apps at their
    .anvil.app addresses while a subdomain isn't connected yet."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self._segs = {"all": self.s_all, "crm": self.s_crm, "tools": self.s_tools}
        self._show("all")

    def _show(self, section):
        rows = catalog.items(section)
        self.app_panel.items = rows
        self.list_count.text = state.plural(len(rows), "app")
        for key, btn in self._segs.items():
            btn.role = ["seg", "on"] if key == section else ["seg"]
            state.set_control_attr(btn, "aria-pressed", "true" if key == section else "false")

    @handle("s_all", "click")
    def s_all_click(self, **event_args):
        self._show("all")

    @handle("s_crm", "click")
    def s_crm_click(self, **event_args):
        self._show("crm")

    @handle("s_tools", "click")
    def s_tools_click(self, **event_args):
        self._show("tools")

    @handle("", "show")
    def form_show(self, **event_args):
        engine = getattr(window, "AOLobby", None)
        if engine:
            apps = [{"key": a["key"], "suite": a["suite"], "name": a["name"], "kind": a["kind"], "line": a["line"],
                     "who": a["who"], "addr": a["addr"], "go": a["go"]} for a in catalog.items()]
            engine.start(anvil.js.get_dom_node(self.lobby), apps)

    @handle("", "hide")
    def form_hide(self, **event_args):
        engine = getattr(window, "AOLobby", None)
        if engine:
            engine.stop()
