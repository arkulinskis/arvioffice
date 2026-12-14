from anvil import *

from ._anvil_designer import VisitRowTemplate


class VisitRow(VisitRowTemplate):
    """Admin -> Apps: one app's short addresses, where it sends people, visits (30 days, all time)."""

    def __init__(self, **properties):
        super().__init__(**properties)
