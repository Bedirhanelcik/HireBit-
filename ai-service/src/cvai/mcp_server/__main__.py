"""`python -m cvai.mcp_server [--project-dir PATH]`, speaking MCP over stdio.

`--project-dir` is the `ai-service` folder, for clients that start the server
from somewhere else. `.env` and `data/` are read from there.
"""

from __future__ import annotations

import argparse
import os

from cvai.mcp_server.server import create_server


def main() -> None:
    parser = argparse.ArgumentParser(prog="cvai.mcp_server")
    parser.add_argument("--project-dir")
    options = parser.parse_args()
    if options.project_dir:
        os.chdir(options.project_dir)
    create_server().run()


if __name__ == "__main__":
    main()
