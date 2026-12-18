"""Operations: logs, live checks, the log analyser agent and self-repair.

`events`      where a log line goes (console, JSON-lines file, recent buffer)
`samples`     anonymous run facts, from the database or from memory
`probes`      live checks: network, Gemini keys, database
`analyzer`    the log analyser agent: measure, diagnose, explain
`remediation` what the service does about a finding, and whether it worked
`monitor`     one pass of the whole loop, on request or on a timer
"""
