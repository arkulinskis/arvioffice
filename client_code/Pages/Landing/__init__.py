from anvil import *
import anvil.js

from ._anvil_designer import LandingTemplate
from ... import catalog, state


class Landing(LandingTemplate):
    """#landing, the hub's front page: the lobby directory board of fourteen apps (hero), short addresses and the seven
    own domains, the app list with section filters, how it works, FAQ. Every app link goes through the hub's redirect
    (/<key>), never straight to the app, so visits are counted and an admin can point the subdomain apps at their
    .anvil.app addresses while a subdomain isn't connected yet."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.board_panel.items = catalog.items()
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

    @handle("browse_button", "click")
    def browse_button_click(self, **event_args):
        anvil.js.get_dom_node(self.apps_wrap).scrollIntoView({"behavior": "smooth", "block": "start"})
