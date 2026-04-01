# Detailed Changelog and Exported Changes

This file tracks the evolution of the EcoCampus application.

## Version 1.0.0 - Initial Prototype
- **Core UI:** Implemented the "Bento Grid" layout with a sidebar navigation.
- **Authentication:** Integrated Firebase Google Login.
- **Marketplace:** Created the item listing and browsing system with "Merit Discount" logic.
- **Lost & Found:** Added reporting and matching interface.

## Version 1.1.0 - AI Integration
- **Gemini Merit Score:** Implemented `calculateMeritScore` to analyze academic data.
- **Image Analysis:** Added `analyzeImage` for automatic marketplace tagging.
- **Chat Support:** Integrated `chatWithGemini` for the Support tab.

## Version 1.2.0 - Security & Reliability
- **Firestore Rules:** Developed a comprehensive `firestore.rules` file with owner-based access and data validation.
- **Error Handling:** Added `handleFirestoreError` to catch and log detailed Firestore permission issues.
- **Meetup Scheduler:** Introduced the `MeetupView` for secure campus handovers.
- **USN Persistence:** Added real-time USN editing in the Workspace tab.

## Version 1.4.0 - Admin & Bidder Ecosystem
- **SQLite Backend:** Refactored the core data layer to use a local SQLite database with an Express.js server for improved performance and local development.
- **Admin Dashboard:** Implemented a robust administrative interface with summary statistics and data management.
- **Data Export:** Added functionality to export users, listings, and bids as JSON, Excel, and PDF.
- **Admin Login:** Introduced a secure admin login (`admin`/`admin`) that bypasses Google OAuth for internal management.
- **Bidder Role:** Added a new "Bidder" user role with a dedicated login and bidding interface in the Investment tab.
- **CRUD Operations:** Implemented full CRUD for listings, lost/found items, bids, and meetups via the new SQLite API.
- **User Management:** Added the ability for admins to delete users and their associated data.
- **Profile Enhancements:** Updated user profiles to include merit scores, skills, and USN, synced with the SQLite backend.
- **API Client:** Centralized all backend interactions in `src/lib/api.ts` for consistency across the application.
