# Verification Results - Multi-Site Support

## Test Case: Associated Press of Pakistan (APP)
- **URL**: [APP Link](https://www.app.com.pk/national/d-8-secretary-general-calls-for-stronger-strategic-communication-at-global-summit-in-istanbul/)
- **Expected Results**:
    - No duplication in content.
    - Dateline "ISLAMABAD..." stripped.
    - Category "National" detected.
    - Tags correctly identified.

## Test Case: ProPakistani
- **URL**: [ProPakistani Link](https://propakistani.pk/2026/04/03/pakistans-digital-payments-hit-3bn-transactions-in-q2-fy26/)
- **Expected Results**:
    - No ads inside content.
    - Category "Business" (from class name) detected.
    - Tags (if any) identified.

## Test Case: Mettis Global
- **URL**: [Mettis Link](https://mettisglobal.news/)
- **Expected Results**:
    - Correct category attribution via keyword matching.
    - Tables preserved if they exist as HTML.

## Summary of Fixes
- Added `.elementor-widget-cmsmasters-post-excerpt` to junk selectors to fix APP duplication.
- Improved `prefixRegex` to handle varied wire-service datelines.
- Enhanced category extraction to support class-based detection for ProPakistani.
