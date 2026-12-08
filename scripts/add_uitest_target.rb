#!/usr/bin/env ruby
# Adds a WouldYouRatherUITests target to the Expo-generated Xcode project.
# Run AFTER expo prebuild and pod install (xcodeproj gem is installed by CocoaPods).
#
# Usage: ruby scripts/add_uitest_target.rb
#
# The script is idempotent: re-running when the target already exists is a no-op.

require 'xcodeproj'
require 'fileutils'

PROJECT_GLOB   = 'ios/*.xcodeproj'
TARGET_NAME    = 'WouldYouRatherUITests'
BUNDLE_ID      = 'com.timfong888.wouldyourather.UITests'
SOURCES_DIR    = File.expand_path('../ios-tests', __dir__)
STOREKIT_SRC   = File.expand_path('../store/ios/Testing.storekit', __dir__)
IOS_DEPLOYMENT = '14.0'

project_path = Dir.glob(PROJECT_GLOB).first
abort "No .xcodeproj found matching #{PROJECT_GLOB}" unless project_path

project = Xcodeproj::Project.open(project_path)

# Idempotent: skip if target already exists.
if project.targets.any? { |t| t.name == TARGET_NAME }
  puts "#{TARGET_NAME} target already exists — nothing to do."
  exit 0
end

# Find the main app target to wire up the host.
app_target = project.targets.find { |t| t.product_type == 'com.apple.product-type.application' }
abort "No application target found in #{project_path}" unless app_target

# --- Create UITest target ---
uitest_target = project.new_target(:ui_test_bundle, TARGET_NAME, :ios, IOS_DEPLOYMENT)
uitest_target.build_configurations.each do |config|
  config.build_settings['BUNDLE_IDENTIFIER']          = BUNDLE_ID
  config.build_settings['TEST_HOST']                  = "$(BUILT_PRODUCTS_DIR)/#{app_target.product_reference.name}/#{app_target.product_reference.name}"
  config.build_settings['SWIFT_VERSION']              = '5.0'
  config.build_settings['TARGETED_DEVICE_FAMILY']     = '1'
  config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = IOS_DEPLOYMENT
end

# --- Source files group and test Swift file ---
ios_dir = File.dirname(project_path)
test_dest = File.join(ios_dir, TARGET_NAME)
FileUtils.mkdir_p(test_dest)

src = File.join(SOURCES_DIR, 'WouldYouRatherUITests.swift')
dst = File.join(test_dest, 'WouldYouRatherUITests.swift')
FileUtils.cp(src, dst)

# Copy Testing.storekit into the test target bundle so SKTestSession can find it.
storekit_dst = File.join(test_dest, 'Testing.storekit')
FileUtils.cp(STOREKIT_SRC, storekit_dst)

# --- Add files to the Xcode group ---
group = project.new_group(TARGET_NAME, TARGET_NAME)

swift_ref     = group.new_file(dst)
storekit_ref  = group.new_file(storekit_dst)

uitest_target.source_build_phase.add_file_reference(swift_ref)

# Testing.storekit goes into the resources phase.
resources_phase = uitest_target.resources_build_phase
resources_phase.add_file_reference(storekit_ref)

# --- Schemes: add the UITest target to the shared scheme's TestAction ---
Xcodeproj::XCScheme.shared_data_dir(project_path).tap do |dir|
  Dir.glob(File.join(dir, '*.xcscheme')).each do |scheme_path|
    scheme = Xcodeproj::XCScheme.new(scheme_path)
    testable = Xcodeproj::XCScheme::TestAction::TestableReference.new(uitest_target)
    scheme.test_action.add_testable(testable)
    scheme.save!
    puts "Updated scheme: #{File.basename(scheme_path)}"
  end
end

project.save
puts "#{TARGET_NAME} target added to #{project_path}"
