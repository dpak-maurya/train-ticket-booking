import React from 'react';
import {
  Box,
  Checkbox,
  FormControlLabel,
  FormGroup,
  Radio,
  RadioGroup,
  FormControl,
  FormLabel,
  TextField,
  Typography
} from '@mui/material';
import { sharedStyles } from '../styles';
import { useAppContext } from '../contexts/AppContext';

const OtherPreferences = () => {
  const { formData, handleChange } = useAppContext();

  return (
    <Box  sx={sharedStyles.container}>
      <Typography variant="h5" gutterBottom align="center" sx={{ fontWeight: 'bold', color: '#333' }}>
        Other Preferences
      </Typography>
      
      <FormGroup>
        <FormControlLabel
          control={
            <Checkbox
              checked={formData.autoUpgradation}
              onChange={handleChange}
              name="autoUpgradation"
            />
          }
          label="Consider for Auto Upgradation"
        />

        <FormControlLabel
          control={
            <Checkbox
              checked={formData.confirmberths}
              onChange={handleChange}
              name="confirmberths"
            />
          }
          label="Book only if confirmed berths are allotted"
        />

        <FormControlLabel
          control={
            <Checkbox
              checked={!!formData.noFood}
              onChange={handleChange}
              name="noFood"
            />
          }
          label="I don't want Food/Beverages"
        />
        <Typography variant="caption" color="text.secondary" sx={{ ml: 4, mt: -0.5 }}>
          Applies to every passenger, whatever their Food Choice. Ticks IRCTC&apos;s single I don&apos;t want
          Food/Beverages box where it&apos;s shown (e.g. Vande Bharat, Tejas). On trains that ask per passenger
          (e.g. Rajdhani), sets each Food Choice to No Food.
        </Typography>
      </FormGroup>

      <FormControl component="fieldset" sx={{ mt: 2 }}>
        <FormLabel component="legend">Travel Insurance (Incl. of GST)</FormLabel>
        <RadioGroup
          name="travelInsuranceOpted"
          value={formData.travelInsuranceOpted}
          onChange={handleChange}
        >
          <FormControlLabel
            value="yes"
            control={<Radio />}
            label="Yes, and I accept the terms & conditions"
          />
          <FormControlLabel
            value="no"
            control={<Radio />}
            label="No, I don't want travel insurance"
          />
        </RadioGroup>
      </FormControl>

      <TextField
        fullWidth
        label="Preferred Coach (optional)"
        name="preferredCoach"
        value={formData.preferredCoach || ''}
        onChange={(e) =>
          handleChange({
            target: {
              name: 'preferredCoach',
              value: e.target.value.toUpperCase(),
              type: 'text',
            },
          })
        }
        placeholder="e.g. B2, A1, S4"
        inputProps={{ maxLength: 5 }}
        helperText="Optional coach number. Filled only when IRCTC shows a Preferred Coach field; leave blank to skip."
        sx={{ mt: 2 }}
      />
    </Box>
  );
};

export default OtherPreferences;
