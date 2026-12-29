# frozen_string_literal: true

# Full screens are copied to docs/. The smaller layouts are put together on one screen, as in
# a TRMNL mashup: trmnlp draws each in the top left slot, so it is moved to its own.
require 'open3'

def run(*command)
  output, status = Open3.capture2(*command)
  status.success? ? output : abort("Failed: #{command.first(3).join(' ')}")
end

def mashup(output, slots)
  layers = slots.flat_map do |file, right, bottom|
    path = "dist/readme/#{file}.png"
    w, h, x, y = run('convert', path, '-format', '%@', 'info:').scan(/\d+/).map(&:to_i)
    left = right ? 800 - x - w : x
    top = bottom ? 480 - y - h : y
    ['(', path, '-crop', "#{w}x#{h}+#{x}+#{y}", '+repage', ')', '-geometry', "+#{left}+#{top}", '-composite']
  end
  run('convert', '-size', '800x480', 'xc:white', *layers, '-strip', "docs/#{output}.png")
end

%w[full-medium-compact full-small-compact full-large-normal full-medium-relaxed full-japanese full-dark].each do |file|
  run('convert', "dist/readme/#{file}.png", '-strip', "docs/#{file}.png")
end
mashup('half-horizontal', [['half-horizontal-1', false, false], ['half-horizontal-2', false, true]])
mashup('half-vertical-quadrants', [['half-vertical', false, false], ['quadrant-1', true, false], ['quadrant-2', true, true]])
