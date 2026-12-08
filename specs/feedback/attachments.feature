@domain:feedback
Feature: Attachments on a bug report
  When a person reports a bug, the person wants to give the team a video, a
  document or any other file that shows it, by choosing it or by dropping it
  onto the bug report, so the bug is understood without a long description.

  Rule: A file that is not a picture becomes an attachment

    Background:
      Given Alice has opened a bug report

    Scenario: A video added to a bug report becomes an attachment
      When Alice adds a video
      Then Alice's bug report has 1 attachment
      And Alice's bug report has 1 screenshot

    Scenario: Something that is not a picture becomes an attachment
      When Alice adds something that is not a picture
      Then Alice's bug report has 1 attachment

  Rule: A bug report carries at most 4 attachments

    Scenario: A video added to 3 attachments becomes the fourth attachment
      Given Alice has a bug report with 3 attachments
      When Alice adds a video
      Then Alice's bug report has 4 attachments

    Scenario: A video added to 4 attachments is refused
      Given Alice has a bug report with 4 attachments
      When Alice adds a video
      Then Alice is told a bug report carries at most 4 attachments
      And Alice's bug report has 4 attachments

  Rule: An attachment is at most 25 MB, and a larger video is compressed to fit

    Background:
      Given Alice has opened a bug report

    Scenario: A video of 25 MB is added
      When Alice adds a video of 25 MB
      Then Alice's bug report has 1 attachment

    Scenario: A video of 40 MB is compressed to fit and added
      When Alice adds a video of 40 MB
      Then Alice's bug report has 1 attachment

    Scenario: A video of 40 MB that cannot be compressed is refused
      Given Alice's device cannot compress videos
      When Alice adds a video of 40 MB
      Then Alice is told a file can be up to 25 MB
      And Alice's bug report has 0 attachments

    Scenario: A document of 26 MB is refused
      When Alice adds a document of 26 MB
      Then Alice is told a file can be up to 25 MB
      And Alice's bug report has 0 attachments

  Rule: The person decides which attachments the team gets
    No counter-example: the team only ever gets the attachments still on the bug report.

    Background:
      Given Alice has described the bug as "The board froze after a move"
      And Alice has a bug report with 1 attachment

    Scenario: An attachment kept on the bug report reaches the team
      When Alice sends the bug report
      Then the team's bug report from Alice has 1 attachment

    Scenario: A removed attachment is no longer on the bug report
      When Alice removes the attachment
      Then Alice's bug report has 0 attachments

    Scenario: A removed attachment never reaches the team
      Given Alice has removed the attachment
      When Alice sends the bug report
      Then the team's bug report from Alice has 0 attachments

  Rule: Files dropped onto a bug report are added like files chosen

    Background:
      Given Alice has opened a bug report

    Scenario: A picture dropped onto the bug report becomes a screenshot
      When Alice drops a picture onto the bug report
      Then Alice's bug report has 2 screenshots

    Scenario: A video dropped onto the bug report becomes an attachment
      When Alice drops a video onto the bug report
      Then Alice's bug report has 1 attachment

    Scenario: A picture and a video dropped together are both added
      When Alice drops a picture and a video onto the bug report
      Then Alice's bug report has 2 screenshots
      And Alice's bug report has 1 attachment

    Scenario: A document of 26 MB dropped onto the bug report is refused
      When Alice drops a document of 26 MB onto the bug report
      Then Alice is told a file can be up to 25 MB
      And Alice's bug report has 0 attachments

  Rule: Dragging files over a bug report shows where to drop them

    Background:
      Given Alice has opened a bug report

    Scenario: A video dragged over the bug report shows where to drop it
      When Alice drags a video over the bug report
      Then the bug report shows where to drop files

    Scenario: A video dragged away stops showing where to drop it
      Given Alice is dragging a video over the bug report
      When Alice drags the video away
      Then the bug report shows no place to drop files
