"""Parses YAML text for skills, roles, projects and documents (ORC-252).

The Skills page parses about 90 YAML texts on each request. The pure-Python
parser spent 0.6 s of 0.73 s there (local, cProfile). The C parser (libyaml,
in the PyYAML wheels) gives the same data several times faster. Without
libyaml, the pure-Python safe loader runs.
"""

from __future__ import annotations

import yaml

SAFE_LOADER = getattr(yaml, "CSafeLoader", yaml.SafeLoader)


def parse(text: str) -> object:
    """The data in one YAML text, like yaml.safe_load. Raises yaml.YAMLError."""
    return yaml.load(text, Loader=SAFE_LOADER)  # a safe loader: plain data only
