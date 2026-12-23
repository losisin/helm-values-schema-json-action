# helm-values-schema-json GitHub Actions

[![CI](https://github.com/losisin/helm-values-schema-json-action/actions/workflows/ci.yaml/badge.svg)](https://github.com/losisin/helm-values-schema-json-action/actions/workflows/ci.yaml)
[![codecov](https://codecov.io/gh/losisin/helm-values-schema-json-action/graph/badge.svg?token=0QQVCFJH84)](https://codecov.io/gh/losisin/helm-values-schema-json-action)
[![Static Badge](https://img.shields.io/badge/licence%20-%20MIT-green)](https://github.com/losisin/helm-values-schema-json-action/blob/main/LICENSE)
[![GitHub release (with filter)](https://img.shields.io/github/v/release/losisin/helm-values-schema-json-action)](https://github.com/losisin/helm-values-schema-json-action/releases)

A GitHub action to generate values schema json file by using helm plugin
[helm-values-schema-json](https://github.com/losisin/helm-values-schema-json).
It always uses latetst version of the plugin.

> [!IMPORTANT] This action runs the plugin's root `helm schema` command only
> (schema generation). Subcommands such as `helm schema lint` and
> `helm schema bundle` are not supported.

> [!IMPORTANT] Plugin v3 generates different schemas than v2 for the same values
> files. For example, it allows `null` for most properties, indents with 2
> spaces, and uses a shorter default `k8s-schema-url`. Regenerate and commit
> your schemas when you upgrade, or `fail-on-diff` will fail. See the plugin's
> [upgrade guide](https://github.com/losisin/helm-values-schema-json/blob/main/docs/upgrading/v2.6-to-v3.0.md)
> for all changes.

## Usage

To use this action, add the following step to your workflow:

```yaml
name: Generate values schema json
on:
  - pull_request
jobs:
  generate:
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4
      with:
        ref: ${{ github.event.pull_request.head.ref }}
      - name: Generate values schema json
        uses: losisin/helm-values-schema-json-action@v4
        with:
          values: values.yaml
```

> [!NOTE] This will only generate json schema but no further action will be
> taken.

## Inputs

The action passes a plugin option only when you set its input. Otherwise the
plugin uses the value from the chart's `.schema.yaml`, and then its own default.
The defaults below are the values used when neither is set.

<!-- prettier-ignore -->
|Name|Description|Default|Required|
|---|---|---|---|
|`directories`|Comma-separated list of chart directories to generate schemas for|`.`|false|
|`recursive`|Look for chart directories recursively inside `directories`|`false`|false|
|`recursive-markers`|Comma-separated list of files that a directory must contain to be picked by `recursive`. Set to an empty string to use all nested directories|`Chart.yaml`|false|
|`hidden`|Include hidden directories (names that start with a dot) when using `recursive`|`false`|false|
|`exclude`|Comma-separated list of directory names to skip when using `recursive`. Supports wildcards like `tmp-*`|`''`|false|
|`config`|Config file to use for all charts, relative to the working directory|`.schema.yaml` in each chart directory|false|
|`values`|Single or comma-separated list of yaml files provided as input or in `.schema.yaml`|`values.yaml`|false|
|`draft`|Draft version of the schema. Accepted values are 4, 6, 7, 2019 and 2020|`2020`|false|
|`output`|Output filename with path to store the generated schema|`values.schema.json`|false|
|`indent`|Indentation spaces (even number)|`2`|false|
|`id`|ID of the schema|`''`|false|
|`ref`|URI reference of the schema. Relative to CWD when using `bundle`|`''`|false|
|`title`|Title of the schema|`''`|false|
|`description`|Description of the schema|`''`|false|
|`additionalProperties`|Additional properties allowed in the schema (bool)|`''`|false|
|`noAdditionalProperties`|Additional properties allowed in the schema, including child objects (bool)|`''`|false|
|`no-default-global`|Disable automatic injection of the `global` property when the schema root does not allow it|`false`|false|
|`nullable`|Which properties allow `null`. One of `auto` (keys that Helm deletes when set to null), `all` or `none`|`auto`|false|
|`markdown-description`|How to write `markdownDescription`. One of `keep`, `copy` (from `description`), `only` (copy and remove `description`) or `drop`|`keep`|false|
|`useHelmDocs`|Read description from helm-docs comments|`false`|false|
|`bundle`|Bundle referenced (`$ref`) subschemas into a single file inside `$defs`|`false`|false|
|`bundle-root`|Root directory to allow local referenced files to be loaded from|`.`|false|
|`bundle-without-id`|Bundle without using `$id` to reference bundled schemas|`false`|false|
|`bundle-strip-schema`|When to remove `$schema` from bundled subschemas. One of `auto` (when redundant or invalid), `keep` or `drop`|`auto`|false|
|`bundle-cache-min`|Minimum cache duration for downloaded schemas, such as `24h` or `30m`|`''`|false|
|`cache`|Keep the schemas that the plugin downloads when bundling in the GitHub Actions cache, and reuse them in later workflow runs|`true`|false|
|`k8s-schema-version`|Version used in the `k8s-schema-url` template for the `$ref: $k8s/...` alias|`v1.33.1` for a single chart, none for multiple charts|false|
|`k8s-schema-url`|URL template used in the `$ref: $k8s/...` alias|`https://raw.githubusercontent.com/yannh/kubernetes-json-schema/master/{{ .K8sSchemaVersion }}/`|false|
|`color`|Color the log output. One of `auto`, `always` or `never`|`auto`|false|
|`quiet`|Only log errors|`false`|false|
|`verbose`|Log everything, including debug messages|`false`|false|
|`git-push`|If true it will commit and push the changes (ignored if `fail-on-diff` is set)|`false`|false|
|`git-push-user-name`|If empty the name of the GitHub Actions bot will be used|`github-actions[bot]`|false|
|`git-push-user-email`|If empty the no-reply email of the GitHub Actions bot will be used|`github-actions[bot]@users.noreply.github.com`|false|
|`git-commit-message`|Commit message|`update values.schema.json`|false|
|`fail-on-diff`|Fail the job if there is any diff found between the generated output and existing file|`false`|false|
|`working-directory`|Working directory where the schema command should run. Useful when using configuration file `.schema.yaml`.|`'.'`|false|

## Outputs

<!-- prettier-ignore -->
|Name|Description|
|---|---|
|`plugin-path`|Path to the cached JSON schema binary|

## Examples

### Fail on diff

To fail the workflow if there is a diff between the generated schema and the
committed one, add the following step to your workflow:

```yaml
name: Generate values schema json
on:
  - pull_request
jobs:
  generate:
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4
      with:
        ref: ${{ github.event.pull_request.head.ref }}
      - name: Generate values schema json
        uses: losisin/helm-values-schema-json-action@v4
        with:
          values: values.yaml
          fail-on-diff: true
```

### Auto commit generated schema

> [!NOTE] This options are ignored if `fail-on-diff: true`.

To automatically commit the generated schema, add the following step to your
workflow:

```yaml
name: Generate values schema json
on:
  - pull_request
jobs:
  generate:
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4
      with:
        ref: ${{ github.event.pull_request.head.ref }}
      - name: Generate values schema json
        uses: losisin/helm-values-schema-json-action@v4
        with:
          values: values.yaml
          git-push: true
```

To overwrite default user and email which is set to `github-actions[bot]` and
add custom commit message, add the following:

```yaml
name: Generate values schema json
on:
  - pull_request
jobs:
  generate:
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4
      with:
        ref: ${{ github.event.pull_request.head.ref }}
      - name: Generate values schema json
        uses: losisin/helm-values-schema-json-action@v4
        with:
          values: values.yaml
          git-push: true
          git-push-user-name: "John Doe"
          git-push-user-email: "john.doe@example.com"
          git-commit-message: "chore: update values schema json"
```

### Generate json schema from multiple files

You can generate schema from mutiple yaml files with values by passing comma
separated list to `input` parameter.

```yaml
name: Generate values schema json
on:
  - pull_request
jobs:
  generate:
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4
      with:
        ref: ${{ github.event.pull_request.head.ref }}
      - name: Generate values schema json
        uses: losisin/helm-values-schema-json-action@v4
        with:
          values: values.yaml,${GITHUB_WORKSPACE}/values2.yaml
          output: my.output.json
          draft: 7
          indent: 2
```

### Overwrite default schema and/or output file

```yaml
name: Generate values schema json
on:
  - pull_request
jobs:
  generate:
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4
      with:
        ref: ${{ github.event.pull_request.head.ref }}
      - name: Generate values schema json
        uses: losisin/helm-values-schema-json-action@v4
        with:
          values: values.yaml
          output: ${GITHUB_WORKSPACE}/my.output.json
          draft: 7
```

### Generate from `.schema.yaml` configuration file

```yaml
name: Generate values schema json
on:
  - pull_request
jobs:
  generate:
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4
      with:
        ref: ${{ github.event.pull_request.head.ref }}
      - name: Generate values schema json
        uses: losisin/helm-values-schema-json-action@v4
        with:
          working-directory: path/to/helm/chart
```

### Generate json schemas for multiple charts

Set `recursive` to generate a schema for every directory that contains a
`Chart.yaml`. Each chart uses its own `.schema.yaml`, if it has one. Paths such
as `values` and `output` are relative to each chart directory.

```yaml
name: Generate values schema json
on:
  - pull_request
jobs:
  generate:
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4
      with:
        ref: ${{ github.event.pull_request.head.ref }}
      - name: Generate values schema json
        uses: losisin/helm-values-schema-json-action@v4
        with:
          directories: charts
          recursive: true
          exclude: node_modules,tmp-*
          git-push: true
```

> [!NOTE] An input such as `output` or `indent` overrides the `.schema.yaml` of
> every chart.

To run in specific charts only, list them without `recursive`:

```yaml
directories: charts/first,charts/second
```

### Cache downloaded schemas

When `bundle` is on, the plugin downloads every remote `$ref`. The action keeps
these downloads in the GitHub Actions cache. The plugin still asks the server if
a schema has changed once its lifetime has passed, which is 5 minutes for
schemas on GitHub. Set `bundle-cache-min` to skip that check for longer:

```yaml
name: Generate values schema json
on:
  - pull_request
jobs:
  generate:
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4
      with:
        ref: ${{ github.event.pull_request.head.ref }}
      - name: Generate values schema json
        uses: losisin/helm-values-schema-json-action@v4
        with:
          bundle: true
          bundle-cache-min: 24h
```

> [!NOTE] A pull request can only use caches from its own runs, its base branch
> and the default branch. To share the cache between pull requests, also run the
> action on `push` to your main branch. Set `cache: false` to turn caching off.

## Issues, Features, Feedback

Your input matters. Feel free to open
[issues](https://github.com/losisin/helm-values-schema-json-action/issues) for
bugs, feature requests, or any feedback you may have. Check if a similar issue
exists before creating a new one, and please use clear titles and explanations
to help understand your point better. Your thoughts help me improve this
project!

### How to Contribute

🌟 Thank you for considering contributing to my project! Your efforts are
incredibly valuable. To get started:

1. Fork the repository.
2. Create your feature branch: `git checkout -b feature/YourFeature`
3. Commit your changes: `git commit -am 'Add: YourFeature'`
4. Push to the branch: `git push origin feature/YourFeature`
5. Submit a pull request! 🚀
