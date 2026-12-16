Pod::Spec.new do |s|
  s.name           = 'HubPasskey'
  s.version        = '1.0.0'
  s.summary        = 'Passkey HUB ID (mafhub.pro): вход и создание ключа через AuthenticationServices'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'Titan'
  s.homepage       = 'https://mafhub.pro'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AuthenticationServices'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
