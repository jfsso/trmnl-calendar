# frozen_string_literal: true

# Draws every generated calendar in Firefox, through the serverless plugin: the ICS
# goes in through a fake calendar host, src/transform.js runs, the markup is drawn.
# Run with scripts/screenshots.sh, which builds first and splits the work by GROUP.
require 'fileutils'
require 'json'

FIXTURES = File.expand_path('../../fixtures', __dir__)
VIEWS = %w[full half_horizontal half_vertical quadrant].freeze
OG = { device: 'og_plus' }.freeze
# As on a device whose owner has the Classic fonts; trmnlp draws the TRMNL ones by default.
CLASSIC = { device: { model: 'og_plus', width: 800, height: 480, bit_depth: 2,
                      screen_classes: 'screen screen--2bit screen--ogv2 screen--md screen--fonts-classic' } }.freeze
SCREENS = {
  'OG' => OG,
  'OG classic fonts' => CLASSIC,
  'OG 1-bit' => { device: 'og_png' },
  'X' => { device: 'v2' },
  'X portrait' => { device: 'v2', orientation: :portrait },
  'X 1-bit' => { device: 'v2', palette: 'bw' },
  'X portrait 1-bit' => { device: 'v2', palette: 'bw', orientation: :portrait },
  'OG portrait' => { device: 'og_plus', orientation: :portrait }
}.freeze

def scenario(name)
  data = JSON.parse(File.read("#{FIXTURES}/#{name}.json"))
  urls = data['feeds'].each_index.map { |i| "https://calendar.test/#{i}.ics" }
  mocks = urls.zip(data['feeds']).to_h do |url, feed|
    answer = feed.is_a?(String) ? { body: feed, headers: { 'Content-Type' => 'text/calendar' } } : { status: feed['status'], body: '' }
    [url, answer]
  end
  fields = { 'ics_url' => urls.join("\n"), 'title' => 'Family Calendar', 'timezone' => 'America/Los_Angeles',
             'date_format' => '%Y-%m-%d (%a)' }.merge(data['fields'] || {})
  { mocks:, custom_fields: fields, now: '2026-03-02T17:00:00Z' }
end

def check(screen, leaks: true, narrow: false)
  expect(screen).to have_no_transform_error
  expect(screen).to have_no_problems
  expect(screen).to have_no_leaked_text if leaks
  expect(screen).to have_no_overflow
  # Only events at the end may be left out: none skipped in the middle, and "and N more" is right.
  shown, more = JSON.parse(screen.evaluate(<<~JS))
    JSON.stringify([
      [...document.querySelectorAll('.column .item:not([data-overflow-label])')].map((item) => item.style.display !== 'none'),
      document.querySelector('[data-overflow-label]')?.textContent.match(/\\d+/)?.[0] ?? '0',
    ])
  JS
  expect(shown.drop_while { it }).to all(be(false)), 'an event was skipped'
  expect(more.to_i).to eq(shown.count(false))
  # A name on more lines than planned pushes its column past the edges; an added label keeps the others' size.
  lines, sizes, icon, headers = JSON.parse(screen.evaluate(<<~JS))
    JSON.stringify([
      [...document.querySelectorAll('.column .calendar-event')].filter((name) => name.offsetParent).map((name) => {
        const range = document.createRange();
        range.selectNodeContents(name);
        const count = new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size;
        name.style.whiteSpace = 'nowrap';
        const needless = count > 1 && range.getBoundingClientRect().width < name.parentElement.getBoundingClientRect().width - 2;
        name.style.whiteSpace = 'pre-line';
        return needless ? 99 : count - name.dataset.clamp;
      }),
      [...new Set([...document.querySelectorAll('.column .label')].filter((label) => label.offsetParent).map((label) => getComputedStyle(label).fontSize))],
      [getComputedStyle(document.querySelector('.title_bar svg')).fill, getComputedStyle(document.querySelector('.title_bar .title')).color],
      [...document.querySelectorAll('.column .group-header')].filter((date) => date.offsetParent).map((date) => {
        const range = document.createRange();
        range.selectNodeContents(date);
        const fits = range.getBoundingClientRect().right <= date.getBoundingClientRect().right;
        return fits ? new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size : 99;
      }),
    ])
  JS
  expect(lines).to all(be <= 0), 'a name takes more lines than max_lines, or wraps with room to spare (99)'
  expect(sizes.size).to be <= 1
  expect(headers).to all(be <= (narrow ? 2 : 1)), 'a date wraps, or sticks out (99)'
  expect(icon.uniq.size).to eq(1), 'the icon is not in the color of the title'
  screen.png_path
end

RSpec.describe 'Calendar' do
  case ENV.fetch('GROUP', nil)
  when 'screens' # every layout on every kind of screen
    SCREENS.each do |label, screen|
      VIEWS.each do |view|
        narrow = label == 'OG portrait' && view != 'full' # no room for "2026-03-04 (Wed)" in one line
        it("household, #{view}, #{label}") { check(trmnl.render(view:, **screen, **scenario('household')), narrow:) }
      end
    end
  when 'scenarios' # every calendar, full screen on both devices
    names = Dir["#{FIXTURES}/*.json"].map { File.basename(it, '.json') }.sort - ['household']
    { 'OG' => OG, 'X' => { device: 'v2' } }.each do |label, screen|
      names.each do |name|
        it("#{name}, full, #{label}") { check(trmnl.render(view: 'full', **screen, **scenario(name)), leaks: name != 'markup_in_titles') }
      end
    end
    %w[household small_text large_text japanese japanese_small].each do |name|
      it("#{name} looks the same with the Classic fonts") do
        columns = [OG, CLASSIC].map do |screen|
          drawn = trmnl.render(view: 'full', **screen, **scenario(name))
          check(drawn)
          drawn.evaluate("JSON.stringify([...document.querySelectorAll('.column')].map((c) => [c.innerText, c.getBoundingClientRect().height]))")
        end
        expect(columns.last).to eq(columns.first)
      end
    end
    it('household, full, OG, dark mode') { check(trmnl.render(view: 'full', dark_mode: true, **OG, **scenario('two_calendars'))) }
  when 'layouts' # the calendars that strain a small layout
    %w[busy long_titles japanese multi_day calendar_down empty].each do |name|
      (VIEWS - ['full']).each do |view|
        it("#{name}, #{view}, OG") { check(trmnl.render(view:, **OG, **scenario(name))) }
      end
    end

    VIEWS.each do |view|
      it("long names, #{view}, X portrait 1-bit") { check(trmnl.render(view:, **SCREENS['X portrait 1-bit'], **scenario('long_names'))) }
    end

    { 'short' => '', 'weekday first' => '%a, %b %-d', 'long' => '%Y-%m-%d (%a)' }.each do |label, date_format|
      %w[small medium large].each do |text_size|
        it "#{label} dates, #{text_size}, X" do
          drawn = scenario('household')
          drawn[:custom_fields].merge!('date_format' => date_format, 'text_size' => text_size)
          check(trmnl.render(view: 'full', device: 'v2', **drawn))
          check(trmnl.render(view: 'quadrant', **SCREENS['X portrait'], **drawn))
        end
      end
    end

    it 'fills the X with larger text, and keeps Small smaller' do
      sizes = %w[small medium large].map do |size|
        drawn = scenario('household')
        drawn[:custom_fields]['text_size'] = size
        [OG, { device: 'v2' }].map do |screen|
          trmnl.render(view: 'full', **screen, **drawn).evaluate("getComputedStyle(document.querySelector('.calendar-event')).fontSize").to_f
        end
      end
      expect(sizes).to all(satisfy { |og, x| x > og })
      expect(sizes[0].last).to be < sizes[1].last
    end

    it 'shows titles as text, never as markup' do
      screen = trmnl.render(view: 'full', **OG, **scenario('markup_in_titles'))
      expect(screen).to have_text('<b>Bold</b> & "quoted"', normalize_ws: true)
      expect(screen).to have_no_css('.layout b')
    end

    it 'counts the events that do not fit' do
      expect(trmnl.render(view: 'quadrant', **OG, **scenario('busy'))).to have_text(/and \d+ more/i)
    end

    it 'stays within TRMNL\'s limits' do
      expect(trmnl.transform(**scenario('large'))).to stay_within_serverless_limits
    end
  when 'strategies' # the same markup, fed by the server and by the webhook
    data = { 'title' => 'Family Calendar', 'updated_at' => '3/2/26 9:00 AM', 'columns' => 5,
             'calendar' => [{ 'date' => '2026-03-03 (Tue)', 'events' => [{ 'summary' => 'Dentist', 'start' => '14:30', 'end' => '15:15' }, { 'summary' => 'Holiday' }] }] }

    VIEWS.each do |view|
      it("polling, #{view}") do
        mocks = { 'https://server.test/calendar' => lambda { |request|
          sent = request.respond_to?(:headers) ? request.headers : request['headers'] || request[:headers]
          key = sent.to_h.transform_keys { it.to_s.downcase }['authorization']
          key == 'Bearer secret' ? { json: data } : { status: 401, json: { error: 'Unauthorized' } }
        } }
        fields = { server_url: 'https://server.test/calendar', auth_key: 'secret' }
        screen = trmnl.plugin('/repo/dist/polling').render(view:, **OG, mocks:, custom_fields: fields)
        expect(screen).to have_text('Dentist')
        check(screen)
      end

      it("webhook, #{view}") do
        screen = trmnl.plugin('/repo/dist/webhook').render(view:, **OG, data:)
        expect(screen).to have_text('Dentist')
        check(screen)
      end

      it("events left out for size are counted, #{view}") do
        days = (1..90).map { |i| { 'date' => "Day #{i}", 'events' => [{ 'summary' => "Event #{i}", 'start' => '14:30' }] } }
        draw = lambda { |more|
          screen = trmnl.plugin('/repo/dist/webhook').render(view:, **OG, data: data.merge(more))
          check(screen)
          screen.evaluate("[...document.querySelectorAll('.column')].map((c) => c.innerText).join('|')")
        }
        all = draw.call('calendar' => days)
        expect(all).to match(/and \d+ more/i)
        expect(draw.call('calendar' => days.first(60), 'omitted' => 30)).to eq(all)
        # Room for every event that was sent, yet not for all there are.
        expect(draw.call('calendar' => days.first(2), 'omitted' => 88)).to match(/Event 2.*and 88 more/im)
      end
    end
  when 'readme' # drawn by scripts/readme_images.sh only
    { 'full-medium-compact' => {},
      'full-small-compact' => { size: 'small' },
      'full-large-normal' => { size: 'large', spacing: 'normal' },
      'full-medium-relaxed' => { spacing: 'relaxed' },
      'full-japanese' => { spacing: 'normal', name: 'sample_japanese' },
      'full-dark' => { size: 'small', spacing: 'normal', dark_mode: true },
      'half-horizontal-1' => { view: 'half_horizontal' },
      'half-horizontal-2' => { view: 'half_horizontal', size: 'small', spacing: 'normal' },
      'half-vertical' => { view: 'half_vertical', spacing: 'normal' },
      'quadrant-1' => { view: 'quadrant', size: 'small' },
      'quadrant-2' => { view: 'quadrant', name: 'sample_japanese' } }.each do |file, options|
      it(file) do
        view, size, spacing, name, dark = { view: 'full', size: 'medium', spacing: 'compact', name: 'sample', dark_mode: false }.merge(options)
                                          .values_at(:view, :size, :spacing, :name, :dark_mode)
        drawn = scenario(name)
        drawn[:custom_fields].merge!('text_size' => size, 'spacing' => spacing)
        FileUtils.mkdir_p('/repo/dist/readme')
        FileUtils.cp(check(trmnl.render(view:, dark_mode: dark, **OG, **drawn)), "/repo/dist/readme/#{file}.png")
      end
    end
  when 'recipe_og', 'recipe_x' # TRMNL's own checks for a plugin that is to be published
    screens = if ENV['GROUP'] == 'recipe_og'
                [{ device: 'og_plus' }, { device: 'og_png' }, { device: 'og_plus', orientation: :portrait }]
              else
                [{ device: 'v2' }, { device: 'v2', orientation: :portrait }]
              end
    household = scenario('household')
    let(:mocks) { household[:mocks] }
    let(:custom_fields) { household[:custom_fields] }
    let(:now) { household[:now] }
    it_behaves_like('a publishable recipe', screens:)
  end
end
