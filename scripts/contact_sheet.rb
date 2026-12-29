# frozen_string_literal: true

# One labelled picture of every screen in a report: ruby contact_sheet.rb REPORT_DIR OUTPUT.png
require 'json'

dir, output = ARGV
examples = JSON.parse(File.read("#{dir}/report.json"))['examples']
tiles = examples.flat_map do |example|
  name = example['description'].delete_prefix('Calendar ')
  name = "FAILED #{name}" unless example['status'] == 'passed'
  example['screens'].filter_map { |screen| ['-label', name, "#{dir}/#{screen['image']}"] if screen['image'] }
end
abort 'No screens in the report' if tiles.empty?
system('montage', *tiles.flatten, '-tile', '4x', '-geometry', '640x640>+12+12', '-background', '#ccc',
       '-pointsize', '18', output, exception: true)
