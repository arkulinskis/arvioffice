from anvil import *

from ._anvil_designer import AppCardTemplate
from ... import state


class AppCard(AppCardTemplate):
    """An app in the app list (landing and #home). item = a row from catalog.items(). The whole card is one link
    through the hub's redirect (/<key> -> the app's address)."""

    def __init__(self, **properties):
        super().__init__(**properties)
        state.set_attr(self, "href", self.item["go"])
        self.badge.visible = bool(self.item.get("badge"))
        self.classes.add("t-" + self.item["section"])
