# infrastructure-snapshot

Do this only once at the start, this will create a point in time snapshot of all the ip addresses that are currently in an environment.

```bash
pnpm nx create infrastructure-snapshot
```

Reruning the command will do nothing for applications that have already been added to the snapshot file.
