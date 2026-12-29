# "make" lists the commands. Each is a thin layer over scripts/, and needs only Docker.
SHELL := bash
.DEFAULT_GOAL := help
.PHONY: help setup build login deploy server server-stop webhook preview lint test screenshots report readme-images
PACKAGES := node_modules/.package-lock.json

help: ## List the commands
	@awk -F ':.*## ' '/^[a-z-]+:.*## / { printf "  make %-15s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

$(PACKAGES): package.json package-lock.json
	@scripts/node.sh npm ci --no-fund --no-audit

setup: ## Install the packages, and trmnlp if you do not have it
	@scripts/setup.sh

build: $(PACKAGES) ## Write the three plugins to dist/
	@scripts/node.sh npm run -s build

login: ## Sign in to TRMNL with an API key; "make deploy" asks by itself
	@scripts/deploy.sh login

deploy: $(PACKAGES) ## Upload: STRATEGY=serverless|polling|webhook PLUGIN_ID=number|new
	@scripts/deploy.sh "$(STRATEGY)"

server: ## Polling: start the server, or replace it after a change; PORT=5000
	@scripts/server.sh start "$(PORT)"

server-stop: ## Polling: stop the server
	@scripts/server.sh stop

webhook: ## Webhook: post the events once; DRY=1 only prints them
	@scripts/server.sh $(if $(DRY),dry-run,webhook)

preview: ## Show the plugin on http://localhost:4567: ICS="https://..."
	@TRMNL_ICS_URL="$${ICS:-$$TRMNL_ICS_URL}" scripts/serve.sh

lint: $(PACKAGES) ## Check the plugins against TRMNL's guidelines
	@scripts/lint.sh

test: $(PACKAGES) ## Run the unit tests
	@scripts/node.sh npm test

screenshots: $(PACKAGES) ## Draw every test calendar to report/; GROUP=layouts for one group
	@scripts/screenshots.sh $(GROUP)

report: ## Put the last screenshots on one page, report/test-report.html
	@scripts/node.sh node scripts/report.js

readme-images: $(PACKAGES) ## Redraw the README's pictures
	@scripts/readme_images.sh
