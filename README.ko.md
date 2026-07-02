# Codex HUD

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md)

Codex CLI를 위한 로컬 HUD입니다. Codex를 패치하거나 다시 빌드하지 않고,
현재 세션의 모델, 프로젝트, Git 상태, context 사용량, usage/weekly 제한,
tool 실행, plan 진행, 최근 prompt/status를 터미널에서 읽기 쉽게 보여줍니다.

Codex의 내장 `/statusline`은 1차 지원되는 footer 항목을 고르는 데 좋습니다.
Codex HUD는 더 큰 외부 패널이나 tmux pane에서 세션 상태를 직관적으로 보고
싶을 때 쓰는 보조 도구입니다.

## 미리보기

```text
Codex HUD gpt-5.3-codex | /Users/me/project git:(main*)
Context ████████████ 100% (502k/258k) | Usage 5h 5% resets 3h 20m | 7d 1% resets 6d 23h
Tools   done sh sed -n ... | done sh git clone ... | run sh npm test
Plan    2/4 Add release-ready docs and tests
Prompt  Build a Codex CLI HUD plugin
```

좁은 split, tmux status, 빠른 상태 확인에는 compact mode를 쓸 수 있습니다.

```text
[gpt-5.3-codex] project-hud main* | ctx 100% | 5h 5% 3h 20m | run npm test
```

## 설치

이 저장소를 받은 뒤 실행합니다.

```bash
cd codex-hud
./install.sh
```

설치 스크립트는 플러그인을 `~/plugins/codex-hud`에 복사하고,
개인 marketplace 파일을 갱신한 뒤 가능한 경우 `codex plugin add
codex-hud@personal`까지 자동으로 실행합니다.

Codex를 다시 시작한 뒤, hook 이벤트까지 기록하고 싶다면 CLI에서 `/hooks`를
열어 Codex HUD hook를 신뢰하면 됩니다. hook를 신뢰하지 않아도 HUD는 Codex
rollout log를 읽어 기본 동작을 수행합니다.

## 항상 켜기

Codex 플러그인은 skill과 hook를 설치할 수 있지만, Codex 시작과 동시에
외부 터미널 패널을 직접 생성하는 공개 API는 아닙니다. Codex HUD는 wrapper를
통해 Codex와 HUD를 함께 엽니다.

- tmux 안에서 실행하면 현재 창을 split하고 옆 pane에서 HUD를 실행합니다.
- tmux가 설치되어 있지만 tmux 밖이면 Codex와 HUD pane이 있는 새 tmux 세션을 만듭니다.
- macOS에서 tmux가 없으면 Terminal.app에 HUD 창을 열고 현재 터미널에서 Codex를 실행합니다.
- Linux에서 tmux가 없으면 일반적인 터미널 에뮬레이터를 시도한 뒤 실패하면 plain Codex로 실행합니다.

한 번만 HUD 포함으로 실행하려면:

```bash
~/plugins/codex-hud/scripts/codex-with-hud
```

앞으로 `codex` 명령을 칠 때마다 HUD도 같이 뜨게 하려면:

```bash
./install.sh --activate-shell
source ~/.zshrc
codex
```

이 옵션은 `~/.zshrc`에 marker가 있는 alias 블록을 추가합니다.

```bash
alias codex="$HOME/plugins/codex-hud/scripts/codex-with-hud"
```

한 번만 wrapper를 우회하고 싶으면 다음처럼 실행합니다.

```bash
CODEX_HUD_DISABLE=1 codex
```

## 명령어

```bash
~/plugins/codex-hud/scripts/codex-hud once
~/plugins/codex-hud/scripts/codex-hud once --compact
~/plugins/codex-hud/scripts/codex-hud watch
~/plugins/codex-hud/scripts/codex-hud launch
~/plugins/codex-hud/scripts/codex-hud doctor
```

특정 세션 로그를 지정할 수도 있습니다.

```bash
~/plugins/codex-hud/scripts/codex-hud once --rollout ~/.codex/sessions/2026/07/02/rollout-example.jsonl
```

tmux status 예시:

```tmux
set -g status-right '#(~/plugins/codex-hud/scripts/codex-hud once --compact --no-color --width 120)'
set -g status-interval 2
```

## 표시하는 내용

- 현재 모델, reasoning effort, 프로젝트 경로, Git branch/dirty 상태
- Context token과 context window 사용률
- Codex 로그에 기록된 five-hour/weekly rate-limit window
- 실행 중이거나 최근 완료된 tool call
- `update_plan`을 사용한 경우 plan 진행률
- 마지막 prompt, 최근 assistant status, 선택적 hook 이벤트

## Hook 동작

플러그인에는 `hooks/hooks.json`이 포함되어 있습니다. 설치 후 Codex가 plugin
hook를 로드하면 `/hooks`에서 검토하고 신뢰할 수 있습니다. hook 출력은
`~/.codex-hud/events.jsonl`과 `~/.codex-hud/state.json`에 저장됩니다.

hook는 관찰 전용입니다. 명령을 승인하거나 차단하거나 수정하지 않고, 로컬
상태 파일만 기록합니다.

## 개인정보

Codex HUD는 local-only 도구입니다. `~/.codex` 아래의 세션 로그를 읽고
`~/.codex-hud` 아래에 HUD 상태를 씁니다. 네트워크 요청을 보내지 않고,
telemetry를 수집하지 않습니다.

## 배포 메모

현재 권장 배포 방식은 GitHub repo를 clone한 뒤 `./install.sh` 또는
`./install.sh --activate-shell`을 실행하는 방식입니다. 이 흐름은 hook 명령이
기준으로 삼는 `~/plugins/codex-hud` 경로와 맞습니다.

Codex의 공개 `/statusline`은 command-based statusline API가 아니라 built-in
item picker에 가깝습니다. 그래서 Codex HUD는 native footer를 가장하지 않고,
외부 panel 또는 tmux-style command output으로 동작합니다.

## 개발

```bash
npm test
node scripts/codex-hud.mjs doctor
```

Codex plugin creator validation script를 설치해둔 환경이라면 repository root를
대상으로 `validate_plugin.py`도 실행하세요.

제품 방향은 `docs/ROADMAP.md`, 배포 구조는 `docs/DISTRIBUTION.md`를 참고하세요.
