# Configuring OpenTogetherTube

OTT is configured using `*.toml` files located in the `env/` directory.

First, a base configuration is loaded from `env/base.toml`. Then, based on the value of `env` (which can also be set using the `NODE_ENV` environment variable), a configuration file is loaded from `env/<env>.toml`. For example, if `env` is set to `production`, then `env/production.toml` will be loaded.

## All available options

The config schema is defined in [ott-config.ts](../server/ott-config.ts). Most config options are also overridable using environment variables, which are also included in the schema.

## Requiring users to log in

By default, anyone can create and join rooms without an account. To require users to log in before they can do anything with rooms, set `allow_anonymous` to `false`:

```toml
[users]
allow_anonymous = false
```

Users that are not logged in will not be able to list, create, view, join, or control rooms. This only restricts rooms: the rest of the site and API, such as registering, logging in, and video previews (`/api/data/previewAdd`), still works without an account. Requests that use a valid admin `api_key` are not affected.

This option is enforced by the Node server, not by the load balancer. If you run `ott-balancer`, it answers `GET /api/room/list` by itself without checking for a login, so anyone can still see the public rooms, including their names, descriptions, user counts, and what is playing. Unlisted and private rooms are not in that list.

To also stop new accounts from being registered, set `enable_registration` to `false` in the same section.

## Setting up Discord authentication

To enable Discord authentication, you must first create a Discord application. You can do this by going to the [Discord Developer Portal](https://discord.com/developers/applications) and clicking "New Application". Give your application a name, then click "Create".

Set the callback URL to `https://<your domain>/<base url>/api/auth/discord/callback`. If you are running OTT locally for development, set it to `http://localhost:8080/api/auth/discord/callback`.