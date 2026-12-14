from anvil import *

from ._anvil_designer import TileTemplate
from ... import state


class Tile(TileTemplate):
    """One line of the landing's lobby directory board. item = a row from catalog.items(); the link goes through the
    hub's redirect (/<key>), which counts the visit and sends the visitor to the app's subdomain or own domain.
    --i staggers the letters sliding into their slot (CSS)."""

    def __init__(self, **properties):
        super().__init__(**properties)
        state.set_attr(self, "href", self.item["go"])
        state.set_attr(self, "aria-label", "%s, %s, suite %s" % (self.item["name"], self.item["kind"], self.item["suite"]))
        state.set_attr(self, "style", "--i: %s" % (int(self.item["n"]) - 1))
        self.classes.add("t-" + self.item["section"])
        if str(self.item["suite"]).endswith("01"):
            self.classes.add("floor-start")
