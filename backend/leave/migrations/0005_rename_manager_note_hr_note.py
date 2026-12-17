from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ("leave", "0004_alter_leaverequest_leave_type"),
    ]

    operations = [
        migrations.RenameField(
            model_name="leaverequest",
            old_name="manager_note",
            new_name="hr_note",
        ),
    ]
