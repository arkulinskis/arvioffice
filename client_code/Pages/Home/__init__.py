from anvil import *

from ._anvil_designer import HomeTemplate
from ... import catalog, state


class Home(HomeTemplate):
    """#home, for signed-in people (mostly the admin): the fourteen apps as cards, each a link through the redirect."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        state.heading(self.hello, 1)
        me = state.me() or {}
        first = (me.get("name") or "").split(" ")[0]
        self.hello.text = "Your apps, %s" % first if first else "Your apps"
        self.app_panel.items = catalog.items()
