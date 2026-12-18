# World TV - build and deploy to a Samsung Tizen TV.
# Machine-specific values live in local.mk (not committed); see local.mk.example.
-include local.mk

TIZEN_HOME ?= $(HOME)/tizen-studio
TV_IP      ?=
PROFILE    ?= WorldTV
APP_ID     := WrldTv0001.WorldTV

TIZEN  := $(TIZEN_HOME)/tools/ide/bin/tizen
SDB    := $(TIZEN_HOME)/tools/sdb
TARGET := $(TV_IP):26101
WGT    := build/WorldTV.wgt

.PHONY: help deps lint test check build connect install run debug deploy data clean

help:
	@echo "make deps     - install dev tools (eslint)"
	@echo "make check    - lint + tests (same as CI)"
	@echo "make build    - package build/WorldTV.wgt"
	@echo "make deploy   - check, build, install and launch on the TV"
	@echo "make debug    - launch on the TV with the remote inspector; prints the port"
	@echo "make data     - build site/reality.json (curated list + guide) locally"
	@echo "make clean    - remove build output"

deps:
	npm ci

lint:
	npm run lint

test:
	npm test

check: lint test

# Package from a staging copy so signature files never land in app/.
# The output name must not contain a space: the TV installer rejects it.
build: clean
	mkdir -p build/stage
	cp app/* build/stage/
	$(TIZEN) package -t wgt -s $(PROFILE) -o "$(CURDIR)/build" -- "$(CURDIR)/build/stage"
	mv build/*.wgt $(WGT)
	rm -rf build/stage
	@ls -l $(WGT)

connect:
	@test -n "$(TV_IP)" || { echo "Set TV_IP in local.mk"; exit 1; }
	$(SDB) connect $(TARGET)

install: build connect
	$(TIZEN) install -n WorldTV.wgt -s $(TARGET) -- "$(CURDIR)/build"

run: connect
	$(TIZEN) run -p $(APP_ID) -s $(TARGET)

debug: connect
	$(SDB) -s $(TARGET) shell 0 debug $(APP_ID)

deploy: check install run

# The published copy is built by .github/workflows/data.yml; this is for local inspection.
data:
	node tools/build-data.js site

clean:
	rm -rf build site
