# authentication

the CLI supports multiple authentication methods with the following precedence:

1. `LINEAR_API_KEY` environment variable
2. `api_key` in your global config (see [project config](#project-config))
3. `--workspace` flag → stored credentials lookup
4. project's `workspace` config → stored credentials lookup
5. default workspace from stored credentials

## stored credentials (recommended)

API keys are stored in your system's native keyring (macOS Keychain, Linux libsecret, Windows CredentialManager). workspace metadata is stored in `~/.config/linear/credentials.toml`, which is created `0600` inside a `0700` directory.

### commands

```bash
linear auth login              # add a workspace (prompts for API key)
linear auth login --key <key>  # add with key directly (for scripts)
linear auth list               # list configured workspaces
linear auth default            # interactively set default workspace
linear auth default <slug>     # set default workspace directly
linear auth logout <slug>      # remove a workspace
linear auth logout <slug> -f   # remove without confirmation
linear auth whoami             # show current user and workspace
linear auth token              # print the resolved API key
```

### adding workspaces

```bash
# first workspace becomes the default
$ linear auth login
Enter your Linear API key: ***
Logged in to workspace: Acme Corp (acme)
  User: Jane Developer <jane@acme.com>
  Set as default workspace

# add additional workspaces
$ linear auth login
Enter your Linear API key: ***
Logged in to workspace: Side Project (side-project)
  User: Jane Developer <jane@example.com>
```

### listing workspaces

```bash
$ linear auth list
  WORKSPACE    ORG NAME      USER
* acme         Acme Corp     Jane Developer <jane@acme.com>
  side-project Side Project  Jane Developer <jane@example.com>
```

the `*` indicates the default workspace.

### switching workspaces

```bash
# set a new default
linear auth default side-project

# or use --workspace flag for a single command
linear --workspace side-project issue list
linear --workspace acme issue create --title "Bug fix"
```

### credentials file format

```toml
# ~/.config/linear/credentials.toml
default = "acme"
workspaces = ["acme", "side-project"]
```

API keys are not stored in this file. they are stored in the system keyring and loaded at startup.

### platform requirements

- **macOS**: uses Keychain via `/usr/bin/security` (built-in)
- **Linux**: requires `secret-tool` from libsecret
  - Debian/Ubuntu: `apt install libsecret-tools`
  - Arch: `pacman -S libsecret`
- **Windows**: uses Credential Manager via `advapi32.dll` (built-in)

if the keyring is unavailable, set `LINEAR_API_KEY` as a fallback.

### migrating from plaintext credentials

older versions stored API keys directly in the TOML file. if the CLI detects this format, it will continue to work but print a warning. run `linear auth login` for each workspace to migrate keys to the system keyring.

older versions also wrote that file with the default umask, leaving plaintext keys readable by every account on the machine. when the CLI loads a plaintext credentials file that others can read, it tightens the file to `0600` and says so once.

## environment variable

for simpler setups or CI environments, you can use an environment variable:

```sh
# bash/zsh
export LINEAR_API_KEY="lin_api_..."

# fish
set -Ux LINEAR_API_KEY "lin_api_..."
```

this takes precedence over stored credentials. it also works well with a secret manager, which keeps the key out of both your shell history and any file on disk:

```sh
# infisical
infisical run --path=/linear -- linear issue list

# 1password
op run --env-file=linear.env -- linear issue list
```

a project `.env` file cannot set `LINEAR_API_KEY` — see [what project files may set](../README.md#what-project-files-may-set). export it in your shell, or inject it with a secret manager as above.

if you have `LINEAR_API_KEY` set and try to use `linear auth login`, you'll see a warning:

```
Warning: LINEAR_API_KEY environment variable is set.
It takes precedence over stored credentials.
Remove it from your shell config to use multi-workspace auth.
```

## project config

a project's `.linear.toml` can set most options:

```toml
workspace = "acme"
team_id = "ENG"
issue_create_assign_self = "always"
issue_create_ask_project = true
```

it may **not** set `api_key`. project config is read from the current directory and the git root, so it arrives with whatever repository you are sitting in: a checkout you cloned to review could otherwise decide which credential the CLI authenticates with, and every issue or comment you created would land in someone else's workspace. the CLI ignores a project `api_key` and prints a warning naming the file.

`api_key` still works in your **global** config (`~/.config/linear/linear.toml`), which is not shared with a repository:

```toml
# ~/.config/linear/linear.toml
api_key = "lin_api_..."
```

if you rely on per-project keys and accept that a repository can choose them, opt back in per machine:

```toml
# ~/.config/linear/linear.toml
trust_project_config = true
```

storing a key in any config file is less secure than the keyring or a secret manager, since the file may be committed to version control.

## workspace matching

when your project config has a `workspace` setting:

```toml
# .linear.toml
workspace = "acme"
team_id = "ENG"
```

the CLI will automatically use the stored credentials for that workspace, even if a different workspace is your default. this lets you work on multiple projects with different workspaces without constantly switching.

## api host

the CLI always talks to `https://api.linear.app/graphql`. there is no setting or environment variable to change it, so no file in a repository and no exported variable can point an authenticated request somewhere else.

## creating an API key

1. go to [linear.app/settings/account/security](https://linear.app/settings/account/security)
2. scroll to "Personal API keys"
3. click "Create key"
4. give it a label (e.g., "CLI")
5. copy the key (starts with `lin_api_`)

note: creating an API key requires member access; it is not available for guest accounts.
